import crypto from 'node:crypto';
import express from 'express';
import { h, fail, str, money, oneOf, requireUser, fmt } from '../lib.js';

export default function walletRoutes(api, { db, config, svc }) {
  api.get('/wallet', h(async (req) => {
    const u = requireUser(req);
    const escrowAsClient = (await db.get(
      `SELECT ifnull(sum(m.amount_cents), 0) s FROM milestones m JOIN contracts k ON k.id = m.contract_id
       WHERE k.client_id = ? AND m.status IN ('funded','submitted','disputed')`, u.id,
    )).s;
    const escrowForMe = (await db.get(
      `SELECT ifnull(sum(m.amount_cents), 0) s FROM milestones m JOIN contracts k ON k.id = m.contract_id
       WHERE k.freelancer_id = ? AND m.status IN ('funded','submitted','disputed')`, u.id,
    )).s;
    return {
      balance_cents: (await db.get('SELECT balance_cents FROM users WHERE id = ?', u.id)).balance_cents,
      escrow_as_client_cents: escrowAsClient,
      escrow_for_me_cents: escrowForMe,
      pending_withdrawals_cents: (await db.get("SELECT ifnull(sum(amount_cents), 0) s FROM withdrawals WHERE user_id = ? AND status = 'pending'", u.id)).s,
      transactions: await db.all('SELECT * FROM transactions WHERE user_id = ? ORDER BY id DESC LIMIT 100', u.id),
      payments: await db.all('SELECT * FROM payments WHERE user_id = ? ORDER BY id DESC LIMIT 20', u.id),
      withdrawals: await db.all('SELECT * FROM withdrawals WHERE user_id = ? ORDER BY id DESC LIMIT 20', u.id),
    };
  }));

  api.post('/wallet/deposit', h(async (req) => {
    const u = requireUser(req);
    const amount = money(req.body.amount, 'Amount', { max: 50_000 });
    if (amount < 100) fail(400, 'The smallest deposit is $1.00.');
    const provider = String(req.body.provider || '');

    if (provider === 'demo') {
      if (!config.demoPayments) fail(400, 'Demo payments are turned off.');
      const { id } = await db.run("INSERT INTO payments (user_id, provider, amount_cents) VALUES (?, 'demo', ?)", u.id, amount);
      await svc.completePayment(await db.get('SELECT * FROM payments WHERE id = ?', id), 'Demo deposit (no real money)');
      return { status: 'completed' };
    }

    if (provider === 'stripe') {
      if (!config.stripeSecretKey) fail(400, 'Card payments are not set up.');
      const { id } = await db.run("INSERT INTO payments (user_id, provider, amount_cents) VALUES (?, 'stripe', ?)", u.id, amount);
      const form = new URLSearchParams({
        mode: 'payment',
        'line_items[0][price_data][currency]': 'usd',
        'line_items[0][price_data][product_data][name]': `${config.siteName} wallet deposit`,
        'line_items[0][price_data][unit_amount]': String(amount),
        'line_items[0][quantity]': '1',
        client_reference_id: String(id),
        'metadata[payment_id]': String(id),
        customer_email: u.email,
        success_url: `${config.baseUrl}/wallet?paid=1`,
        cancel_url: `${config.baseUrl}/wallet?cancelled=1`,
      });
      const r = await fetch('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: { Authorization: `Bearer ${config.stripeSecretKey}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: form,
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        await db.run("UPDATE payments SET status = 'failed', admin_note = ? WHERE id = ?", String(data?.error?.message || r.status), id);
        fail(502, 'Could not start the card payment. Please try again later.');
      }
      await db.run('UPDATE payments SET external_id = ? WHERE id = ?', data.id, id);
      return { status: 'redirect', url: data.url };
    }

    // Manual "send money" (bKash, Nagad, bank transfer...): the user sends the money and enters the transaction ID;
    // an admin checks it and approves.
    const account = config.manualAccounts.find((a) => a.method === provider);
    if (!account) fail(400, 'Choose a payment method.');
    const reference = str(req.body.reference, 'Transaction ID', { min: 4, max: 100 });
    const sender = str(req.body.sender, 'Sender number / account', { max: 100 });
    if (await db.get("SELECT 1 x FROM payments WHERE provider = ? AND external_id = ? AND status != 'failed'", provider, reference)) {
      fail(409, 'This transaction ID was already submitted.');
    }
    const { id } = await db.run('INSERT INTO payments (user_id, provider, amount_cents, external_id, sender) VALUES (?, ?, ?, ?, ?)',
      u.id, provider, amount, reference, sender);
    for (const a of await db.all("SELECT id FROM users WHERE role = 'admin'")) {
      await svc.notify(a.id, `Deposit to check: ${fmt(amount)} via ${provider} (TrxID ${reference}).`, '/admin');
    }
    return { status: 'pending', id };
  }));

  api.post('/wallet/withdraw', h(async (req) => {
    const u = requireUser(req);
    const amount = money(req.body.amount, 'Amount');
    if (amount < config.minWithdrawalCents) fail(400, `The smallest withdrawal is ${fmt(config.minWithdrawalCents)}.`);
    const method = oneOf(req.body.method, 'Method', ['bKash', 'Nagad', 'Bank transfer', 'PayPal', 'Payoneer']);
    const details = str(req.body.account_details, 'Account details', { min: 4, max: 500 });
    const id = await db.tx(async () => {
      const r = await db.run('INSERT INTO withdrawals (user_id, amount_cents, method, account_details) VALUES (?, ?, ?, ?)', u.id, amount, method, details);
      await svc.debit(u.id, amount, 'withdrawal', `Withdrawal to ${method}`, 'withdrawal', r.id);
      for (const a of await db.all("SELECT id FROM users WHERE role = 'admin'")) await svc.notify(a.id, `Withdrawal request: ${fmt(amount)} via ${method}.`, '/admin');
      return r.id;
    });
    return await db.get('SELECT * FROM withdrawals WHERE id = ?', id);
  }));
}

// Stripe webhook: credits the wallet when Checkout finishes. Mounted with a raw body parser (see app.js).
walletRoutes.webhook = (app, { db, config, svc }) => {
  app.post('/api/payments/stripe/webhook', express.raw({ type: '*/*', limit: '1mb' }), async (req, res, next) => {
    if (!config.stripeWebhookSecret) return res.status(404).end();
    const sig = String(req.headers['stripe-signature'] || '');
    const parts = Object.fromEntries(sig.split(',').map((p) => p.split('=')).filter((p) => p.length === 2).map(([k, v]) => [k, v]));
    const signatures = sig.split(',').filter((p) => p.startsWith('v1=')).map((p) => p.slice(3));
    const t = Number(parts.t);
    if (!t || !signatures.length || Math.abs(Date.now() / 1000 - t) > 300) return res.status(400).send('bad signature');
    const expected = crypto.createHmac('sha256', config.stripeWebhookSecret).update(`${t}.${req.body.toString('utf8')}`).digest('hex');
    const ok = signatures.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
    if (!ok) return res.status(400).send('bad signature');

    let event;
    try { event = JSON.parse(req.body.toString('utf8')); } catch { return res.status(400).send('bad json'); }
    if (event.type === 'checkout.session.completed' && event.data?.object?.payment_status === 'paid') {
      const s = event.data.object;
      try {
        const p = await db.get("SELECT * FROM payments WHERE id = ? AND provider = 'stripe'", Number(s.metadata?.payment_id || s.client_reference_id) || 0);
        if (p && p.external_id === s.id && p.amount_cents === s.amount_total) await svc.completePayment(p, 'Paid by card (Stripe)');
      } catch (e) {
        return next(e); // a 500 makes Stripe retry later
      }
    }
    return res.json({ received: true });
  });
};
