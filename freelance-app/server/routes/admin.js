import { h, fail, str, money, oneOf, intId, requireRole, page, fmt } from '../lib.js';
import { dump, pack, fileName, runBackup, getState } from '../backup.js';

export default function adminRoutes(api, { db, svc, config }) {
  const admin = (req) => requireRole(req, 'admin');

  api.get('/admin/stats', h(async (req) => {
    admin(req);
    const one = async (sql) => Number((await db.get(sql)).n);
    const q = {
      users: "SELECT count(*) n FROM users WHERE role != 'admin'",
      clients: "SELECT count(*) n FROM users WHERE role = 'client'",
      freelancers: "SELECT count(*) n FROM users WHERE role = 'freelancer'",
      open_jobs: "SELECT count(*) n FROM jobs WHERE status = 'open'",
      active_contracts: "SELECT count(*) n FROM contracts WHERE status = 'active'",
      escrow_cents: "SELECT ifnull(sum(amount_cents), 0) n FROM milestones WHERE status IN ('funded','submitted','disputed')",
      wallets_cents: 'SELECT ifnull(sum(balance_cents), 0) n FROM users',
      revenue_cents: "SELECT ifnull(sum(amount_cents), 0) n FROM transactions WHERE user_id IS NULL AND type = 'platform_fee'",
      paid_out_cents: "SELECT ifnull(sum(amount_cents), 0) n FROM withdrawals WHERE status = 'paid'",
      pending_payments: "SELECT count(*) n FROM payments WHERE status = 'pending' AND provider NOT IN ('stripe','demo')",
      pending_withdrawals: "SELECT count(*) n FROM withdrawals WHERE status = 'pending'",
      open_disputes: "SELECT count(*) n FROM disputes WHERE status = 'open'",
    };
    const out = {};
    for (const [k, sql] of Object.entries(q)) out[k] = await one(sql);
    out.last_backup = JSON.parse((await getState(db, 'last_backup')) || 'null');
    out.backup = {
      encrypted: Boolean(config.backupPassword),
      email: Boolean(config.smtp.host && config.smtp.to),
      folder: Boolean(config.backupDir),
      database: db.dialect,
    };
    return out;
  }));

  api.get('/admin/users', h(async (req) => {
    admin(req);
    const { limit, offset } = page(req, 50);
    const q = `%${String(req.query.q || '').slice(0, 100)}%`;
    return db.all(
      `SELECT id, name, email, role, status, balance_cents, created_at FROM users
       WHERE name LIKE ? OR email LIKE ? ORDER BY id DESC LIMIT ? OFFSET ?`, q, q, limit, offset,
    );
  }));

  api.post('/admin/users/:id/status', h(async (req) => {
    const me = admin(req);
    const id = intId(req.params.id);
    if (id === me.id) fail(400, 'You cannot change your own account.');
    const status = oneOf(req.body.status, 'Status', ['active', 'suspended']);
    const r = await db.run("UPDATE users SET status = ? WHERE id = ? AND role != 'admin'", status, id);
    if (!r.changes) fail(404, 'User not found.');
    if (status === 'suspended') await db.run('DELETE FROM sessions WHERE user_id = ?', id);
    return { ok: true };
  }));

  api.get('/admin/jobs', h(async (req) => {
    admin(req);
    const { limit, offset } = page(req, 50);
    return db.all(
      `SELECT j.id, j.title, j.status, j.category, j.created_at, u.name client_name FROM jobs j JOIN users u ON u.id = j.client_id
       ORDER BY j.id DESC LIMIT ? OFFSET ?`, limit, offset,
    );
  }));

  api.post('/admin/jobs/:id/remove', h(async (req) => {
    admin(req);
    const j = await db.get('SELECT * FROM jobs WHERE id = ?', intId(req.params.id));
    if (!j) fail(404, 'Job not found.');
    const reason = str(req.body.reason, 'Reason', { required: false, max: 500 });
    await db.tx(async () => {
      await db.run("UPDATE jobs SET status = 'removed' WHERE id = ?", j.id);
      await db.run("UPDATE proposals SET status = 'declined' WHERE job_id = ? AND status IN ('submitted','shortlisted')", j.id);
      await svc.notify(j.client_id, `Your job "${j.title}" was removed by our team.${reason ? ` Reason: ${reason}` : ''}`, '/my-jobs');
    });
    return { ok: true };
  }));

  // ----- deposits sent by bKash / Nagad / bank -----
  api.get('/admin/payments', h(async (req) => {
    admin(req);
    return db.all(
      `SELECT p.*, u.name user_name, u.email user_email FROM payments p JOIN users u ON u.id = p.user_id
       ORDER BY p.status = 'pending' DESC, p.id DESC LIMIT 200`,
    );
  }));
  api.post('/admin/payments/:id/approve', h(async (req) => {
    admin(req);
    const p = await db.get('SELECT * FROM payments WHERE id = ?', intId(req.params.id));
    if (!p || p.status !== 'pending') fail(409, 'This payment is not pending.');
    // Admin may correct the amount if the money received differs from what the user typed.
    if (req.body.amount != null && req.body.amount !== '') {
      const amount = money(req.body.amount, 'Amount');
      await db.run("UPDATE payments SET amount_cents = ? WHERE id = ? AND status = 'pending'", amount, p.id);
      p.amount_cents = amount;
    }
    await svc.completePayment(p, str(req.body.note, 'Note', { required: false, max: 500 }) || 'Approved by admin');
    return { ok: true };
  }));
  api.post('/admin/payments/:id/reject', h(async (req) => {
    admin(req);
    const note = str(req.body.note, 'Reason', { required: false, max: 500 });
    const p = await db.get('SELECT * FROM payments WHERE id = ?', intId(req.params.id));
    const r = await db.run("UPDATE payments SET status = 'failed', admin_note = ?, completed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", note, p?.id ?? 0);
    if (!r.changes) fail(409, 'This payment is not pending.');
    await svc.notify(p.user_id, `Your deposit of ${fmt(p.amount_cents)} (TrxID ${p.external_id}) could not be verified.${note ? ` ${note}` : ''}`, '/wallet');
    return { ok: true };
  }));

  // ----- withdrawals -----
  api.get('/admin/withdrawals', h(async (req) => {
    admin(req);
    return db.all(
      `SELECT w.*, u.name user_name, u.email user_email FROM withdrawals w JOIN users u ON u.id = w.user_id
       ORDER BY w.status = 'pending' DESC, w.id DESC LIMIT 200`,
    );
  }));
  api.post('/admin/withdrawals/:id/paid', h(async (req) => {
    admin(req);
    const note = str(req.body.note, 'Note', { required: false, max: 500 });
    const w = await db.get('SELECT * FROM withdrawals WHERE id = ?', intId(req.params.id));
    const r = await db.run("UPDATE withdrawals SET status = 'paid', admin_note = ?, processed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", note, w?.id ?? 0);
    if (!r.changes) fail(409, 'This withdrawal is not pending.');
    await svc.notify(w.user_id, `Your withdrawal of ${fmt(w.amount_cents)} to ${w.method} was sent.`, '/wallet');
    return { ok: true };
  }));
  api.post('/admin/withdrawals/:id/reject', h(async (req) => {
    admin(req);
    const note = str(req.body.note, 'Reason', { required: false, max: 500 });
    const w = await db.get('SELECT * FROM withdrawals WHERE id = ?', intId(req.params.id));
    await db.tx(async () => {
      const r = await db.run("UPDATE withdrawals SET status = 'rejected', admin_note = ?, processed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'pending'", note, w?.id ?? 0);
      if (!r.changes) fail(409, 'This withdrawal is not pending.');
      await svc.credit(w.user_id, w.amount_cents, 'withdrawal_reversal', 'Withdrawal rejected — money returned', 'withdrawal', w.id);
      await svc.notify(w.user_id, `Your withdrawal of ${fmt(w.amount_cents)} was rejected and returned to your wallet.${note ? ` ${note}` : ''}`, '/wallet');
    });
    return { ok: true };
  }));

  // ----- disputes -----
  api.get('/admin/disputes', h(async (req) => {
    admin(req);
    return db.all(
      `SELECT d.*, m.title milestone_title, m.amount_cents, m.submission_note, k.title contract_title,
         c.name client_name, f.name freelancer_name, r.name raised_by_name
       FROM disputes d JOIN milestones m ON m.id = d.milestone_id JOIN contracts k ON k.id = d.contract_id
       JOIN users c ON c.id = k.client_id JOIN users f ON f.id = k.freelancer_id JOIN users r ON r.id = d.raised_by
       ORDER BY d.status = 'open' DESC, d.id DESC LIMIT 200`,
    );
  }));
  // freelancer_amount: how much of the escrow goes to the freelancer (0 = full refund, full amount = full release).
  api.post('/admin/disputes/:id/resolve', h(async (req) => {
    admin(req);
    const d = await db.get('SELECT * FROM disputes WHERE id = ?', intId(req.params.id));
    if (!d || d.status !== 'open') fail(409, 'This dispute is not open.');
    const m = await db.get('SELECT * FROM milestones WHERE id = ?', d.milestone_id);
    const k = await db.get('SELECT * FROM contracts WHERE id = ?', d.contract_id);
    const share = money(req.body.freelancer_amount, 'Freelancer amount', { allowZero: true });
    if (share > m.amount_cents) fail(400, `The freelancer amount cannot be more than ${fmt(m.amount_cents)}.`);
    const note = str(req.body.note, 'Decision note', { required: false, max: 2000 });
    const resolution = share === 0 ? 'refund' : share === m.amount_cents ? 'release' : 'split';
    await db.tx(async () => {
      await svc.releaseMilestone(m, k, { freelancerShare: share, reason: 'dispute' });
      await db.run("UPDATE disputes SET status = 'resolved', resolution = ?, freelancer_share_cents = ?, admin_note = ?, resolved_at = CURRENT_TIMESTAMP WHERE id = ?",
        resolution, share, note, d.id);
      for (const uid of [k.client_id, k.freelancer_id]) {
        await svc.notify(uid, `The dispute on "${m.title}" was resolved: ${fmt(share)} to the freelancer, ${fmt(m.amount_cents - share)} back to the client.`, `/contracts/${k.id}`);
      }
    });
    return { ok: true };
  }));

  // Full database download (encrypted when BACKUP_PASSWORD is set). Restore with: node server/backup.js restore <file>
  api.get('/admin/backup', h(async (req, res) => {
    admin(req);
    const packed = pack(await dump(db), config.backupPassword);
    res.set('Content-Type', 'application/octet-stream');
    res.set('Content-Disposition', `attachment; filename="${fileName(packed.ext)}"`);
    res.set('Cache-Control', 'no-store');
    res.send(packed.buffer);
  }));

  // Run the automatic backup now (save + email), e.g. to test the email settings.
  api.post('/admin/backup/run', h(async (req) => {
    admin(req);
    if (!config.backupDir && !(config.smtp.host && config.smtp.to)) fail(400, 'Automatic backups are not set up (BACKUP_EMAIL_TO + SMTP settings, or BACKUP_DIR).');
    try {
      return { done: await runBackup(db, config) };
    } catch (e) {
      fail(502, `Backup failed: ${e.message}`);
    }
    return undefined;
  }));

  api.get('/admin/revenue', h(async (req) => {
    admin(req);
    return db.all('SELECT * FROM transactions WHERE user_id IS NULL ORDER BY id DESC LIMIT 200');
  }));
}
