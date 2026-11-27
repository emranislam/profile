import { h, fail, str, money, intId, publicUser, requireUser, fmt } from '../lib.js';

export default function contractRoutes(api, { db, svc }) {
  function loadContract(req, id) {
    const u = requireUser(req);
    const k = db.get('SELECT * FROM contracts WHERE id = ?', intId(id));
    if (!k || (k.client_id !== u.id && k.freelancer_id !== u.id && u.role !== 'admin')) fail(404, 'Contract not found.');
    return { u, k, isClient: k.client_id === u.id, isFreelancer: k.freelancer_id === u.id };
  }
  function loadMilestone(req) {
    const m = db.get('SELECT * FROM milestones WHERE id = ?', intId(req.params.id));
    if (!m) fail(404, 'Milestone not found.');
    return { m, ...loadContract(req, m.contract_id) };
  }
  const other = (k, u) => (k.client_id === u.id ? k.freelancer_id : k.client_id);
  const link = (k) => `/contracts/${k.id}`;

  api.get('/contracts', h((req) => {
    const u = requireUser(req);
    return db.all(
      `SELECT k.*, c.name client_name, f.name freelancer_name,
         (SELECT ifnull(sum(amount_cents), 0) FROM milestones WHERE contract_id = k.id AND status IN ('funded','submitted','disputed')) escrow_cents,
         (SELECT ifnull(sum(amount_cents), 0) FROM milestones WHERE contract_id = k.id AND status = 'released') paid_cents,
         (SELECT count(*) FROM milestones WHERE contract_id = k.id AND status = 'submitted') awaiting_review
       FROM contracts k JOIN users c ON c.id = k.client_id JOIN users f ON f.id = k.freelancer_id
       WHERE k.client_id = ? OR k.freelancer_id = ? ORDER BY k.status = 'active' DESC, k.id DESC`, u.id, u.id,
    );
  }));

  api.get('/contracts/:id', h((req) => {
    const { u, k } = loadContract(req, req.params.id);
    const client = db.get('SELECT * FROM users WHERE id = ?', k.client_id);
    const freelancer = db.get('SELECT * FROM users WHERE id = ?', k.freelancer_id);
    const milestones = db.all('SELECT * FROM milestones WHERE contract_id = ? ORDER BY id', k.id);
    const sum = (st) => milestones.filter((m) => st.includes(m.status)).reduce((s, m) => s + m.amount_cents, 0);
    const conv = db.get('SELECT id FROM conversations WHERE client_id = ? AND freelancer_id = ? AND job_id = ?', k.client_id, k.freelancer_id, k.job_id);
    return {
      contract: k,
      client: publicUser(client),
      freelancer: publicUser(freelancer),
      milestones,
      totals: { escrow: sum(['funded', 'submitted', 'disputed']), paid: sum(['released']), pending: sum(['pending']), refunded: sum(['refunded']) },
      reviews: db.all('SELECT * FROM reviews WHERE contract_id = ?', k.id),
      disputes: db.all('SELECT * FROM disputes WHERE contract_id = ? ORDER BY id DESC', k.id),
      conversation_id: conv?.id || null,
      role: k.client_id === u.id ? 'client' : k.freelancer_id === u.id ? 'freelancer' : 'admin',
    };
  }));

  // Either side can add a milestone. One added by the freelancer is a request: the client still has to fund it.
  api.post('/contracts/:id/milestones', h((req) => {
    const { u, k, isClient, isFreelancer } = loadContract(req, req.params.id);
    if (!isClient && !isFreelancer) fail(403, 'Not your contract.');
    if (k.status !== 'active') fail(409, 'This contract has ended.');
    if (db.get('SELECT count(*) n FROM milestones WHERE contract_id = ?', k.id).n >= 100) fail(400, 'Too many milestones on this contract.');
    const title = str(req.body.title, 'Title', { max: 150 });
    const amount = money(req.body.amount, 'Amount');
    const due = str(req.body.due_date, 'Due date', { required: false, max: 10 });
    const { id } = db.tx(() => {
      const r = db.run('INSERT INTO milestones (contract_id, title, amount_cents, due_date, created_by) VALUES (?, ?, ?, ?, ?)', k.id, title, amount, due, u.id);
      const m = db.get('SELECT * FROM milestones WHERE id = ?', r.id);
      if (isClient && req.body.fund) svc.fundMilestone(m, k);
      else svc.notify(other(k, u), `${u.name} added milestone "${title}" (${fmt(amount)})${isFreelancer ? ' — please fund it to approve' : ''}.`, link(k));
      return r;
    });
    return db.get('SELECT * FROM milestones WHERE id = ?', id);
  }));

  // Hourly contracts: the freelancer logs hours, which become a payment request at the contract rate.
  api.post('/contracts/:id/hours', h((req) => {
    const { u, k, isFreelancer } = loadContract(req, req.params.id);
    if (!isFreelancer) fail(403, 'Only the freelancer can log hours.');
    if (k.type !== 'hourly') fail(400, 'Hours are only logged on hourly contracts.');
    if (k.status !== 'active') fail(409, 'This contract has ended.');
    const hours = Number(req.body.hours);
    if (!Number.isFinite(hours) || hours <= 0 || hours > 80) fail(400, 'Hours must be between 0 and 80.');
    const note = str(req.body.note, 'Work description', { max: 2000 });
    const amount = Math.round(hours * k.rate_cents);
    const title = `${hours} h @ ${fmt(k.rate_cents)}/hr — ${note.slice(0, 80)}`;
    const { id } = db.run(
      'INSERT INTO milestones (contract_id, title, amount_cents, created_by, submission_note) VALUES (?, ?, ?, ?, ?)', k.id, title, amount, u.id, note,
    );
    svc.notify(k.client_id, `${u.name} logged ${hours} hours (${fmt(amount)}) on "${k.title}".`, link(k));
    return db.get('SELECT * FROM milestones WHERE id = ?', id);
  }));

  api.post('/milestones/:id/fund', h((req) => {
    const { m, k, isClient } = loadMilestone(req);
    if (!isClient) fail(403, 'Only the client can fund milestones.');
    if (k.status !== 'active') fail(409, 'This contract has ended.');
    svc.fundMilestone(m, k);
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  // Funds (if needed) and releases in one step — handy for approving logged hours.
  api.post('/milestones/:id/pay', h((req) => {
    const { m, k, isClient } = loadMilestone(req);
    if (!isClient) fail(403, 'Only the client can pay.');
    if (m.status !== 'pending') fail(409, 'This milestone is not waiting for payment.');
    db.tx(() => {
      svc.fundMilestone(m, k);
      svc.releaseMilestone(db.get('SELECT * FROM milestones WHERE id = ?', m.id), k);
    });
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/milestones/:id/submit', h((req) => {
    const { u, m, k, isFreelancer } = loadMilestone(req);
    if (!isFreelancer) fail(403, 'Only the freelancer can submit work.');
    const note = str(req.body.note, 'Message to client', { max: 5000 });
    const r = db.run("UPDATE milestones SET status = 'submitted', submission_note = ?, updated_at = datetime('now') WHERE id = ? AND status = 'funded'", note, m.id);
    if (!r.changes) fail(409, 'Only funded milestones can be submitted.');
    svc.notify(k.client_id, `${u.name} submitted work for "${m.title}". Review it and release the payment.`, link(k));
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/milestones/:id/request-changes', h((req) => {
    const { m, k, isClient } = loadMilestone(req);
    if (!isClient) fail(403, 'Only the client can request changes.');
    const note = str(req.body.note, 'What should change', { max: 5000 });
    const r = db.run("UPDATE milestones SET status = 'funded', updated_at = datetime('now') WHERE id = ? AND status = 'submitted'", m.id);
    if (!r.changes) fail(409, 'Only submitted work can be sent back.');
    svc.notify(k.freelancer_id, `Changes requested on "${m.title}": ${note.slice(0, 200)}`, link(k));
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/milestones/:id/release', h((req) => {
    const { m, k, isClient } = loadMilestone(req);
    if (!isClient) fail(403, 'Only the client can release payment.');
    if (!['funded', 'submitted'].includes(m.status)) fail(409, 'This milestone has no money in escrow.');
    svc.releaseMilestone(m, k);
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  // The freelancer can give escrowed money back to the client at any time.
  api.post('/milestones/:id/refund', h((req) => {
    const { m, k, isFreelancer } = loadMilestone(req);
    if (!isFreelancer) fail(403, 'Only the freelancer can refund a funded milestone (clients can open a dispute).');
    if (!['funded', 'submitted'].includes(m.status)) fail(409, 'This milestone has no money in escrow.');
    svc.refundMilestone(m, k);
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/milestones/:id/cancel', h((req) => {
    const { u, m, k, isClient, isFreelancer } = loadMilestone(req);
    if (!isClient && !isFreelancer) fail(403, 'Not your contract.');
    const r = db.run("UPDATE milestones SET status = 'cancelled', updated_at = datetime('now') WHERE id = ? AND status = 'pending'", m.id);
    if (!r.changes) fail(409, 'Only unfunded milestones can be cancelled.');
    svc.notify(other(k, u), `${u.name} cancelled milestone "${m.title}".`, link(k));
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/milestones/:id/dispute', h((req) => {
    const { u, m, k, isClient, isFreelancer } = loadMilestone(req);
    if (!isClient && !isFreelancer) fail(403, 'Not your contract.');
    const reason = str(req.body.reason, 'Reason', { min: 20, max: 5000 });
    db.tx(() => {
      const r = db.run("UPDATE milestones SET status = 'disputed', updated_at = datetime('now') WHERE id = ? AND status IN ('funded','submitted')", m.id);
      if (!r.changes) fail(409, 'Only milestones with money in escrow can be disputed.');
      db.run('INSERT INTO disputes (contract_id, milestone_id, raised_by, reason) VALUES (?, ?, ?, ?)', k.id, m.id, u.id, reason);
      svc.notify(other(k, u), `${u.name} opened a dispute on "${m.title}". Our team will review it.`, link(k));
      for (const a of db.all("SELECT id FROM users WHERE role = 'admin'")) svc.notify(a.id, `New dispute on contract "${k.title}".`, '/admin');
    });
    return db.get('SELECT * FROM milestones WHERE id = ?', m.id);
  }));

  api.post('/contracts/:id/end', h((req) => {
    const { u, k, isClient, isFreelancer } = loadContract(req, req.params.id);
    if (!isClient && !isFreelancer) fail(403, 'Not your contract.');
    if (k.status !== 'active') fail(409, 'This contract has already ended.');
    const held = db.get("SELECT count(*) n FROM milestones WHERE contract_id = ? AND status IN ('funded','submitted','disputed')", k.id).n;
    if (held) fail(409, 'Money is still in escrow. Release, refund or settle every funded milestone first.');
    db.tx(() => {
      db.run("UPDATE milestones SET status = 'cancelled', updated_at = datetime('now') WHERE contract_id = ? AND status = 'pending'", k.id);
      const paid = db.get("SELECT count(*) n FROM milestones WHERE contract_id = ? AND status = 'released'", k.id).n;
      db.run("UPDATE contracts SET status = ?, ended_at = datetime('now') WHERE id = ?", paid ? 'completed' : 'cancelled', k.id);
      const j = db.get('SELECT * FROM jobs WHERE id = ?', k.job_id);
      if (j.status === 'in_progress' && !db.get("SELECT 1 x FROM contracts WHERE job_id = ? AND status = 'active'", j.id)) {
        db.run("UPDATE jobs SET status = 'closed' WHERE id = ?", j.id);
      }
      svc.notify(other(k, u), `${u.name} ended the contract "${k.title}". You can now leave feedback.`, link(k));
    });
    return { ok: true };
  }));

  api.post('/contracts/:id/review', h((req) => {
    const { u, k, isClient, isFreelancer } = loadContract(req, req.params.id);
    if (!isClient && !isFreelancer) fail(403, 'Not your contract.');
    if (k.status === 'active') fail(409, 'Feedback can be left once the contract has ended.');
    const rating = Number(req.body.rating);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) fail(400, 'Rating must be 1 to 5 stars.');
    const comment = str(req.body.comment, 'Comment', { required: false, max: 2000 });
    if (db.get('SELECT 1 x FROM reviews WHERE contract_id = ? AND reviewer_id = ?', k.id, u.id)) fail(409, 'You already left feedback.');
    db.run('INSERT INTO reviews (contract_id, reviewer_id, reviewee_id, rating, comment) VALUES (?, ?, ?, ?, ?)', k.id, u.id, other(k, u), rating, comment);
    svc.notify(other(k, u), `${u.name} left you ${rating}-star feedback.`, `/users/${other(k, u)}`);
    return { ok: true };
  }));
}
