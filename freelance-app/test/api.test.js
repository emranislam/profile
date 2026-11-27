// End-to-end API tests: a client hires a freelancer, money moves through escrow, an admin settles a dispute.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { openDb } from '../server/db.js';
import { createApp, loadConfig } from '../server/app.js';

let server; let base; let db;

before(async () => {
  db = openDb(':memory:');
  const config = loadConfig({ ADMIN_EMAIL: 'admin@test.io', ADMIN_PASSWORD: 'adminpass1', PLATFORM_FEE_PERCENT: '10', MANUAL_PAYMENT_ACCOUNTS: 'bKash:01700000000', STRIPE_WEBHOOK_SECRET: 'whsec_test' });
  server = createApp({ db, config }).listen(0);
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

function agent() {
  let cookie = '';
  const call = async (method, url, body) => {
    const r = await fetch(base + url, {
      method,
      headers: { ...(body !== undefined && { 'Content-Type': 'application/json' }), ...(cookie && { Cookie: cookie }) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const set = r.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const data = await r.json().catch(() => null);
    return { status: r.status, data };
  };
  return { get: (u) => call('GET', u), post: (u, b = {}) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u, {}) };
}
const ok = (r) => { assert.ok(r.status < 300, `${r.status} ${JSON.stringify(r.data)}`); return r.data; };

const client = agent(); const freelancer = agent(); const other = agent(); const admin = agent();
const state = {};

test('sign up, log in and roles', async () => {
  ok(await client.post('/auth/signup', { name: 'Cora Client', email: 'cora@test.io', password: 'password1', role: 'client' }));
  ok(await freelancer.post('/auth/signup', { name: 'Fred Free', email: 'fred@test.io', password: 'password1', role: 'freelancer' }));
  ok(await other.post('/auth/signup', { name: 'Olga Other', email: 'olga@test.io', password: 'password1', role: 'freelancer' }));
  assert.equal((await client.post('/auth/signup', { name: 'X', email: 'cora@test.io', password: 'password1', role: 'client' })).status, 400);
  assert.equal((await agent().post('/auth/signup', { name: 'Again', email: 'CORA@test.io', password: 'password1', role: 'client' })).status, 409);
  assert.equal((await agent().post('/auth/signup', { name: 'Evil', email: 'e@test.io', password: 'password1', role: 'admin' })).status, 400);
  assert.equal((await agent().post('/auth/login', { email: 'cora@test.io', password: 'wrong' })).status, 401);
  ok(await admin.post('/auth/login', { email: 'admin@test.io', password: 'adminpass1' }));
  assert.equal(ok(await client.get('/auth/me')).user.role, 'client');
});

test('non-JSON writes are refused (CSRF guard)', async () => {
  const r = await fetch(`${base}/auth/logout`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'a=1' });
  assert.equal(r.status, 415);
});

test('client posts a job, freelancers apply', async () => {
  assert.equal((await freelancer.post('/jobs', {})).status, 403);
  const job = ok(await client.post('/jobs', {
    title: 'Build a landing page for my bakery', description: 'A responsive landing page with menu, gallery and contact form. Must look great on phones.',
    category: 'Web Development', budget_type: 'fixed', budget_min: 300, budget_max: 500, skills: 'HTML, CSS, React',
  }));
  state.job = job;
  assert.deepEqual(job.skills, ['HTML', 'CSS', 'React']);
  const list = ok(await agent().get('/jobs?q=bakery'));
  assert.equal(list.total, 1);

  assert.equal((await freelancer.post(`/jobs/${job.id}/proposals`, { cover_letter: 'too short', bid: 400 })).status, 400);
  const letter = 'I have built many landing pages for small food businesses and can deliver this in one week.';
  state.proposal = ok(await freelancer.post(`/jobs/${job.id}/proposals`, { cover_letter: letter, bid: 400, duration: '1 week' }));
  assert.equal((await freelancer.post(`/jobs/${job.id}/proposals`, { cover_letter: letter, bid: 400 })).status, 409);
  state.otherProposal = ok(await other.post(`/jobs/${job.id}/proposals`, { cover_letter: letter, bid: 350 }));

  const asOwner = ok(await client.get(`/jobs/${job.id}`));
  assert.equal(asOwner.proposals.length, 2);
  const asStranger = ok(await other.get(`/jobs/${job.id}`));
  assert.equal(asStranger.proposals, undefined);
  assert.equal(asStranger.myProposal.id, state.otherProposal.id);
});

test('messages: freelancer can only start a chat about a job they applied to', async () => {
  const me = ok(await client.get('/auth/me')).user;
  assert.equal((await freelancer.post('/conversations', { user_id: me.id })).status, 403);
  const { id } = ok(await freelancer.post('/conversations', { user_id: me.id, job_id: state.job.id }));
  ok(await freelancer.post(`/conversations/${id}/messages`, { body: 'Hi! Happy to answer any questions.' }));
  assert.equal(ok(await client.get('/auth/me')).unreadMessages, 1);
  const msgs = ok(await client.get(`/conversations/${id}/messages`));
  assert.equal(msgs.length, 1);
  assert.equal(ok(await client.get('/auth/me')).unreadMessages, 0);
  assert.equal((await other.get(`/conversations/${id}/messages`)).status, 404);
});

test('hiring with too little balance fails and changes nothing', async () => {
  const r = await client.post(`/proposals/${state.proposal.id}/hire`, {
    milestones: [{ title: 'Design', amount: 150 }, { title: 'Build', amount: 250 }], fund_first: true,
  });
  assert.equal(r.status, 400);
  assert.match(r.data.error, /Not enough balance/);
  assert.equal(ok(await client.get('/contracts')).length, 0);
  assert.equal(ok(await client.get(`/jobs/${state.job.id}`)).job.status, 'open');
});

test('deposit, hire, fund, submit, release — with the platform fee', async () => {
  ok(await client.post('/wallet/deposit', { amount: 500, provider: 'demo' }));
  assert.equal(ok(await client.get('/wallet')).balance_cents, 50000);

  const { contract_id } = ok(await client.post(`/proposals/${state.proposal.id}/hire`, {
    milestones: [{ title: 'Design', amount: 150 }, { title: 'Build', amount: 250 }], fund_first: true,
  }));
  state.contractId = contract_id;
  const c = ok(await client.get(`/contracts/${contract_id}`));
  assert.equal(c.milestones[0].status, 'funded');
  assert.equal(c.totals.escrow, 15000);
  assert.equal(ok(await client.get('/wallet')).balance_cents, 35000);
  assert.equal(ok(await client.get(`/jobs/${state.job.id}`)).job.status, 'in_progress');
  assert.equal((await other.get(`/contracts/${contract_id}`)).status, 404);

  const [m1, m2] = c.milestones;
  assert.equal((await client.post(`/milestones/${m1.id}/submit`, { note: 'x' })).status, 403);
  assert.equal((await freelancer.post(`/milestones/${m2.id}/submit`, { note: 'early' })).status, 409); // not funded
  ok(await freelancer.post(`/milestones/${m1.id}/submit`, { note: 'Designs are in the shared folder.' }));
  ok(await client.post(`/milestones/${m1.id}/request-changes`, { note: 'Please use a warmer color.' }));
  ok(await freelancer.post(`/milestones/${m1.id}/submit`, { note: 'Updated.' }));
  assert.equal((await freelancer.post(`/milestones/${m1.id}/release`)).status, 403);
  ok(await client.post(`/milestones/${m1.id}/release`));
  assert.equal((await client.post(`/milestones/${m1.id}/release`)).status, 409); // no double payment

  assert.equal(ok(await freelancer.get('/wallet')).balance_cents, 13500); // $150 - 10%
  assert.equal(ok(await admin.get('/admin/stats')).revenue_cents, 1500);
  state.m2 = m2;
});

test('dispute settled by admin with a split', async () => {
  ok(await client.post(`/milestones/${state.m2.id}/fund`));
  assert.equal(ok(await client.get('/wallet')).balance_cents, 10000);
  assert.equal((await client.post(`/milestones/${state.m2.id}/dispute`, { reason: 'short' })).status, 400);
  ok(await client.post(`/milestones/${state.m2.id}/dispute`, { reason: 'The build does not match the agreed design at all.' }));
  assert.equal((await client.post(`/contracts/${state.contractId}/end`)).status, 409); // money still held

  const [d] = ok(await admin.get('/admin/disputes'));
  assert.equal((await client.post(`/admin/disputes/${d.id}/resolve`, { freelancer_amount: 100 })).status, 403);
  assert.equal((await admin.post(`/admin/disputes/${d.id}/resolve`, { freelancer_amount: 999 })).status, 400);
  ok(await admin.post(`/admin/disputes/${d.id}/resolve`, { freelancer_amount: 100, note: 'Half done.' }));
  assert.equal(ok(await client.get('/wallet')).balance_cents, 25000); // 100 + 150 back
  assert.equal(ok(await freelancer.get('/wallet')).balance_cents, 13500 + 9000);
});

test('end contract and leave reviews', async () => {
  assert.equal((await client.post(`/contracts/${state.contractId}/review`, { rating: 5 })).status, 409);
  ok(await client.post(`/contracts/${state.contractId}/end`));
  ok(await client.post(`/contracts/${state.contractId}/review`, { rating: 4, comment: 'Good work.' }));
  ok(await freelancer.post(`/contracts/${state.contractId}/review`, { rating: 5, comment: 'Great client.' }));
  assert.equal((await client.post(`/contracts/${state.contractId}/review`, { rating: 5 })).status, 409);
  const me = ok(await freelancer.get('/auth/me')).user;
  const profile = ok(await agent().get(`/users/${me.id}`));
  assert.equal(profile.stats.rating, 4);
  assert.equal(profile.stats.completed, 1);
  assert.equal(profile.user.email, undefined); // private data stays private
  assert.equal(ok(await client.get(`/jobs/${state.job.id}`)).job.status, 'closed');
});

test('withdrawals: held, then paid or returned', async () => {
  assert.equal((await freelancer.post('/wallet/withdraw', { amount: 5, method: 'bKash', account_details: '01711111111' })).status, 400);
  assert.equal((await freelancer.post('/wallet/withdraw', { amount: 1000, method: 'bKash', account_details: '01711111111' })).status, 400);
  const w1 = ok(await freelancer.post('/wallet/withdraw', { amount: 100, method: 'bKash', account_details: '01711111111' }));
  const w2 = ok(await freelancer.post('/wallet/withdraw', { amount: 50, method: 'Nagad', account_details: '01711111111' }));
  assert.equal(ok(await freelancer.get('/wallet')).balance_cents, 22500 - 15000);
  ok(await admin.post(`/admin/withdrawals/${w1.id}/paid`, { note: 'TrxID ABC' }));
  ok(await admin.post(`/admin/withdrawals/${w2.id}/reject`, { note: 'Wrong number' }));
  assert.equal((await admin.post(`/admin/withdrawals/${w2.id}/reject`)).status, 409);
  assert.equal(ok(await freelancer.get('/wallet')).balance_cents, 22500 - 10000);
});

test('manual bKash deposit approved by admin', async () => {
  const r = ok(await client.post('/wallet/deposit', { amount: 20, provider: 'bKash', reference: 'TRX12345', sender: '01800000000' }));
  assert.equal(r.status, 'pending');
  assert.equal((await client.post('/wallet/deposit', { amount: 20, provider: 'bKash', reference: 'TRX12345', sender: '018' })).status, 409);
  ok(await admin.post(`/admin/payments/${r.id}/approve`, {}));
  assert.equal((await admin.post(`/admin/payments/${r.id}/approve`, {})).status, 409);
  assert.equal(ok(await client.get('/wallet')).balance_cents, 25000 + 2000);
});

test('hourly contract: log hours and pay', async () => {
  const job = ok(await client.post('/jobs', {
    title: 'Ongoing help with WordPress sites', description: 'Need someone a few hours a week to update plugins and fix small issues on our sites.',
    category: 'Web Development', budget_type: 'hourly', budget_min: 10, budget_max: 20,
  }));
  const p = ok(await other.post(`/jobs/${job.id}/proposals`, { cover_letter: 'I maintain over thirty WordPress sites and can start this week, available 10 hours weekly.', bid: 15 }));
  const { contract_id } = ok(await client.post(`/proposals/${p.id}/hire`, {}));
  assert.equal((await freelancer.post(`/contracts/${contract_id}/hours`, { hours: 2, note: 'x' })).status, 404);
  const m = ok(await other.post(`/contracts/${contract_id}/hours`, { hours: 4, note: 'Updated plugins on 3 sites' }));
  assert.equal(m.amount_cents, 6000);
  ok(await client.post(`/milestones/${m.id}/pay`));
  assert.equal(ok(await other.get('/wallet')).balance_cents, 5400);
  assert.equal(ok(await client.get(`/jobs/${job.id}`)).job.status, 'open'); // hourly jobs stay open for more hires
});

test('suspended users are logged out and blocked', async () => {
  const me = ok(await other.get('/auth/me')).user;
  ok(await admin.post(`/admin/users/${me.id}/status`, { status: 'suspended' }));
  assert.equal(ok(await other.get('/auth/me')).user, null);
  assert.equal((await agent().post('/auth/login', { email: 'olga@test.io', password: 'password1' })).status, 403);
  assert.equal((await agent().get(`/users/${me.id}`)).status, 404);
});

test('Stripe webhook credits once, only with a valid signature', async () => {
  const me = ok(await client.get('/auth/me')).user;
  const before = ok(await client.get('/wallet')).balance_cents;
  const pid = db.run("INSERT INTO payments (user_id, provider, amount_cents, external_id) VALUES (?, 'stripe', 3000, 'cs_test_1')", me.id).id;
  const body = JSON.stringify({ type: 'checkout.session.completed', data: { object: { id: 'cs_test_1', payment_status: 'paid', amount_total: 3000, metadata: { payment_id: String(pid) } } } });
  const send = (secret) => {
    const t = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
    return fetch(`${base}/payments/stripe/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'Stripe-Signature': `t=${t},v1=${sig}` }, body });
  };
  assert.equal((await send('wrong')).status, 400);
  assert.equal(ok(await client.get('/wallet')).balance_cents, before);
  assert.equal((await send('whsec_test')).status, 200);
  assert.equal((await send('whsec_test')).status, 200); // Stripe may retry
  assert.equal(ok(await client.get('/wallet')).balance_cents, before + 3000);
});

test('ledger matches balances', () => {
  for (const u of db.all('SELECT id, balance_cents FROM users')) {
    const s = db.get('SELECT ifnull(sum(amount_cents), 0) s FROM transactions WHERE user_id = ?', u.id).s;
    assert.equal(s, u.balance_cents, `user ${u.id}`);
  }
  // Money in = wallets + escrow + fees + paid out
  const deposits = db.get("SELECT sum(amount_cents) s FROM transactions WHERE type = 'deposit'").s;
  const wallets = db.get('SELECT sum(balance_cents) s FROM users').s;
  const escrow = db.get("SELECT ifnull(sum(amount_cents), 0) s FROM milestones WHERE status IN ('funded','submitted','disputed')").s;
  const fees = db.get("SELECT sum(amount_cents) s FROM transactions WHERE type = 'platform_fee'").s;
  const out = db.get("SELECT ifnull(sum(amount_cents), 0) s FROM withdrawals WHERE status = 'paid'").s;
  assert.equal(deposits, wallets + escrow + fees + out);
});
