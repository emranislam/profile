import {
  CATEGORIES, h, fail, str, oneOf, money, intId, skillList, publicUser, requireUser, requireRole, page, fmt,
} from '../lib.js';
import { userStats } from './people.js';

const jobOut = (j) => ({ ...j, skills: JSON.parse(j.skills || '[]') });

export default function jobRoutes(api, { db, svc }) {
  function readJobInput(b) {
    const title = str(b.title, 'Title', { min: 10, max: 150 });
    const description = str(b.description, 'Description', { min: 30, max: 10000 });
    const category = oneOf(b.category, 'Category', CATEGORIES);
    const budget_type = oneOf(b.budget_type, 'Budget type', ['fixed', 'hourly']);
    const min = money(b.budget_min, budget_type === 'fixed' ? 'Budget' : 'Minimum rate');
    const max = b.budget_max === '' || b.budget_max == null ? min : money(b.budget_max, 'Maximum');
    if (max < min) fail(400, 'Maximum must be at least the minimum.');
    const experience_level = oneOf(b.experience_level || 'intermediate', 'Experience level', ['entry', 'intermediate', 'expert']);
    const duration = str(b.duration, 'Duration', { required: false, max: 60 });
    const skills = skillList(b.skills);
    return { title, description, category, budget_type, min, max, experience_level, duration, skills };
  }

  function loadJob(id) {
    const j = db.get('SELECT * FROM jobs WHERE id = ?', intId(id));
    if (!j) fail(404, 'Job not found.');
    return j;
  }

  // ----- browse -----
  api.get('/jobs', h((req) => {
    const { limit, offset, page: p } = page(req, 15);
    const where = ["j.status = 'open'", "c.status = 'active'"];
    const params = [];
    const q = req.query;
    if (q.q) {
      where.push('(j.title LIKE ? OR j.description LIKE ? OR j.skills LIKE ?)');
      const s = `%${String(q.q).slice(0, 100)}%`;
      params.push(s, s, s);
    }
    if (q.category && CATEGORIES.includes(q.category)) { where.push('j.category = ?'); params.push(q.category); }
    if (q.budget_type === 'fixed' || q.budget_type === 'hourly') { where.push('j.budget_type = ?'); params.push(q.budget_type); }
    if (['entry', 'intermediate', 'expert'].includes(q.experience)) { where.push('j.experience_level = ?'); params.push(q.experience); }
    if (q.min) { where.push('j.budget_max_cents >= ?'); params.push(Math.round(Number(q.min) * 100) || 0); }
    if (q.max) { where.push('j.budget_min_cents <= ?'); params.push(Math.round(Number(q.max) * 100) || 0); }
    const order = q.sort === 'budget' ? 'j.budget_max_cents DESC' : 'j.id DESC';
    const from = `FROM jobs j JOIN users c ON c.id = j.client_id WHERE ${where.join(' AND ')}`;
    const total = db.get(`SELECT count(*) n ${from}`, ...params).n;
    const rows = db.all(
      `SELECT j.*, c.name client_name, c.country client_country,
         (SELECT count(*) FROM proposals p WHERE p.job_id = j.id AND p.status != 'withdrawn') proposals_count
       ${from} ORDER BY ${order} LIMIT ? OFFSET ?`, ...params, limit, offset,
    );
    const saved = req.user ? new Set(db.all('SELECT job_id FROM saved_jobs WHERE user_id = ?', req.user.id).map((r) => r.job_id)) : new Set();
    return { total, page: p, pages: Math.ceil(total / limit), items: rows.map((j) => ({ ...jobOut(j), saved: saved.has(j.id) })) };
  }));

  api.get('/jobs/mine', h((req) => {
    const u = requireRole(req, 'client');
    return db.all(
      `SELECT j.*, (SELECT count(*) FROM proposals p WHERE p.job_id = j.id AND p.status NOT IN ('withdrawn')) proposals_count,
         (SELECT count(*) FROM contracts k WHERE k.job_id = j.id) hires
       FROM jobs j WHERE j.client_id = ? AND j.status != 'removed' ORDER BY j.id DESC`, u.id,
    ).map(jobOut);
  }));

  api.get('/jobs/saved', h((req) => {
    const u = requireUser(req);
    return db.all(
      `SELECT j.*, c.name client_name FROM saved_jobs s JOIN jobs j ON j.id = s.job_id JOIN users c ON c.id = j.client_id
       WHERE s.user_id = ? AND j.status = 'open' ORDER BY j.id DESC`, u.id,
    ).map((j) => ({ ...jobOut(j), saved: true }));
  }));

  api.get('/jobs/:id', h((req) => {
    const j = loadJob(req.params.id);
    const isOwner = req.user?.id === j.client_id;
    if (j.status === 'removed' && !isOwner && req.user?.role !== 'admin') fail(404, 'Job not found.');
    const client = db.get('SELECT * FROM users WHERE id = ?', j.client_id);
    const out = {
      job: jobOut(j),
      client: { ...publicUser(client), stats: userStats(db, client.id) },
      proposals_count: db.get("SELECT count(*) n FROM proposals WHERE job_id = ? AND status != 'withdrawn'", j.id).n,
      isOwner,
    };
    if (req.user) {
      out.myProposal = db.get('SELECT * FROM proposals WHERE job_id = ? AND freelancer_id = ?', j.id, req.user.id) || null;
      out.saved = Boolean(db.get('SELECT 1 x FROM saved_jobs WHERE user_id = ? AND job_id = ?', req.user.id, j.id));
    }
    if (isOwner) {
      out.proposals = db.all(
        `SELECT p.*, u.name, u.title, u.country, u.avatar_url, u.hourly_rate_cents, u.skills,
           (SELECT round(avg(rating), 2) FROM reviews WHERE reviewee_id = u.id) rating,
           (SELECT count(*) FROM reviews WHERE reviewee_id = u.id) reviews,
           (SELECT id FROM contracts WHERE proposal_id = p.id) contract_id
         FROM proposals p JOIN users u ON u.id = p.freelancer_id
         WHERE p.job_id = ? AND p.status != 'withdrawn'
         ORDER BY p.status = 'hired' DESC, p.status = 'shortlisted' DESC, p.status = 'declined' ASC, p.id DESC`, j.id,
      ).map((p) => ({ ...p, skills: JSON.parse(p.skills || '[]') }));
    }
    return out;
  }));

  // ----- post / edit / close -----
  api.post('/jobs', h((req) => {
    const u = requireRole(req, 'client');
    const i = readJobInput(req.body);
    const { id } = db.run(
      `INSERT INTO jobs (client_id, title, description, category, skills, budget_type, budget_min_cents, budget_max_cents, experience_level, duration)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      u.id, i.title, i.description, i.category, JSON.stringify(i.skills), i.budget_type, i.min, i.max, i.experience_level, i.duration,
    );
    return jobOut(db.get('SELECT * FROM jobs WHERE id = ?', id));
  }));

  api.put('/jobs/:id', h((req) => {
    const u = requireRole(req, 'client');
    const j = loadJob(req.params.id);
    if (j.client_id !== u.id) fail(403, 'This is not your job.');
    if (j.status !== 'open') fail(409, 'Only open jobs can be edited.');
    const i = readJobInput(req.body);
    db.run(
      `UPDATE jobs SET title = ?, description = ?, category = ?, skills = ?, budget_type = ?, budget_min_cents = ?,
       budget_max_cents = ?, experience_level = ?, duration = ? WHERE id = ?`,
      i.title, i.description, i.category, JSON.stringify(i.skills), i.budget_type, i.min, i.max, i.experience_level, i.duration, j.id,
    );
    return jobOut(db.get('SELECT * FROM jobs WHERE id = ?', j.id));
  }));

  api.post('/jobs/:id/close', h((req) => {
    const u = requireRole(req, 'client');
    const j = loadJob(req.params.id);
    if (j.client_id !== u.id) fail(403, 'This is not your job.');
    if (!['open', 'in_progress'].includes(j.status)) fail(409, 'This job is already closed.');
    db.tx(() => {
      // Closing stops new proposals; contracts already hired keep running.
      db.run("UPDATE jobs SET status = 'closed' WHERE id = ?", j.id);
      for (const p of db.all("SELECT * FROM proposals WHERE job_id = ? AND status IN ('submitted','shortlisted')", j.id)) {
        db.run("UPDATE proposals SET status = 'declined' WHERE id = ?", p.id);
        svc.notify(p.freelancer_id, `The job "${j.title}" was closed by the client.`, `/jobs/${j.id}`);
      }
    });
    return { ok: true, status: 'closed' };
  }));

  api.post('/jobs/:id/save', h((req) => {
    const u = requireUser(req);
    const j = loadJob(req.params.id);
    db.run('INSERT OR IGNORE INTO saved_jobs (user_id, job_id) VALUES (?, ?)', u.id, j.id);
    return { saved: true };
  }));
  api.delete('/jobs/:id/save', h((req) => {
    const u = requireUser(req);
    db.run('DELETE FROM saved_jobs WHERE user_id = ? AND job_id = ?', u.id, intId(req.params.id));
    return { saved: false };
  }));

  // ----- proposals -----
  api.post('/jobs/:id/proposals', h((req) => {
    const u = requireRole(req, 'freelancer');
    const j = loadJob(req.params.id);
    if (j.status !== 'open') fail(409, 'This job is no longer accepting proposals.');
    const cover = str(req.body.cover_letter, 'Cover letter', { min: 50, max: 5000 });
    const bid = money(req.body.bid, j.budget_type === 'hourly' ? 'Hourly rate' : 'Bid');
    const duration = str(req.body.duration, 'Estimated duration', { required: false, max: 60 });
    const existing = db.get('SELECT * FROM proposals WHERE job_id = ? AND freelancer_id = ?', j.id, u.id);
    if (existing && existing.status !== 'withdrawn') fail(409, 'You already sent a proposal for this job.');
    let id;
    if (existing) {
      db.run("UPDATE proposals SET cover_letter = ?, bid_cents = ?, duration = ?, status = 'submitted', created_at = datetime('now') WHERE id = ?",
        cover, bid, duration, existing.id);
      id = existing.id;
    } else {
      id = db.run('INSERT INTO proposals (job_id, freelancer_id, cover_letter, bid_cents, duration) VALUES (?, ?, ?, ?, ?)',
        j.id, u.id, cover, bid, duration).id;
    }
    svc.notify(j.client_id, `${u.name} sent a proposal (${fmt(bid)}${j.budget_type === 'hourly' ? '/hr' : ''}) for "${j.title}".`, `/jobs/${j.id}`);
    return db.get('SELECT * FROM proposals WHERE id = ?', id);
  }));

  api.get('/proposals/mine', h((req) => {
    const u = requireRole(req, 'freelancer');
    return db.all(
      `SELECT p.*, j.title job_title, j.budget_type, j.status job_status, c.name client_name,
         (SELECT id FROM contracts WHERE proposal_id = p.id) contract_id
       FROM proposals p JOIN jobs j ON j.id = p.job_id JOIN users c ON c.id = j.client_id
       WHERE p.freelancer_id = ? ORDER BY p.id DESC`, u.id,
    );
  }));

  function loadProposalForClient(req) {
    const u = requireRole(req, 'client');
    const p = db.get('SELECT * FROM proposals WHERE id = ?', intId(req.params.id));
    if (!p) fail(404, 'Proposal not found.');
    const j = db.get('SELECT * FROM jobs WHERE id = ?', p.job_id);
    if (j.client_id !== u.id) fail(403, 'This proposal is not for your job.');
    return { u, p, j };
  }

  api.post('/proposals/:id/withdraw', h((req) => {
    const u = requireRole(req, 'freelancer');
    const r = db.run("UPDATE proposals SET status = 'withdrawn' WHERE id = ? AND freelancer_id = ? AND status IN ('submitted','shortlisted')",
      intId(req.params.id), u.id);
    if (!r.changes) fail(409, 'This proposal cannot be withdrawn.');
    return { ok: true };
  }));

  for (const [action, from, to] of [['shortlist', ['submitted'], 'shortlisted'], ['decline', ['submitted', 'shortlisted'], 'declined']]) {
    api.post(`/proposals/:id/${action}`, h((req) => {
      const { p, j } = loadProposalForClient(req);
      if (!from.includes(p.status)) fail(409, `This proposal cannot be ${to}.`);
      db.run('UPDATE proposals SET status = ? WHERE id = ?', to, p.id);
      if (to === 'declined') svc.notify(p.freelancer_id, `Your proposal for "${j.title}" was declined.`, `/jobs/${j.id}`);
      return { ok: true, status: to };
    }));
  }

  // Hire: creates the contract, optional first milestones, and can fund the first one right away.
  api.post('/proposals/:id/hire', h((req) => {
    const { u, p, j } = loadProposalForClient(req);
    if (!['submitted', 'shortlisted'].includes(p.status)) fail(409, 'This proposal cannot be hired.');
    if (j.status !== 'open') fail(409, 'This job is not open.');
    const title = str(req.body.title || j.title, 'Contract title', { max: 150 });
    const freelancer = db.get('SELECT * FROM users WHERE id = ?', p.freelancer_id);
    if (freelancer.status !== 'active') fail(409, 'This freelancer account is not active.');

    let milestones = [];
    let rate = 0;
    if (j.budget_type === 'hourly') {
      rate = money(req.body.rate ?? p.bid_cents / 100, 'Hourly rate');
    } else {
      const list = Array.isArray(req.body.milestones) && req.body.milestones.length
        ? req.body.milestones : [{ title: 'Project delivery', amount: p.bid_cents / 100 }];
      if (list.length > 20) fail(400, 'At most 20 milestones.');
      milestones = list.map((m, i) => ({
        title: str(m.title, `Milestone ${i + 1} title`, { max: 150 }),
        amount: money(m.amount, `Milestone ${i + 1} amount`),
        due: str(m.due_date, 'Due date', { required: false, max: 10 }),
      }));
      rate = milestones.reduce((s, m) => s + m.amount, 0);
    }

    const contractId = db.tx(() => {
      const { id } = db.run(
        'INSERT INTO contracts (job_id, proposal_id, client_id, freelancer_id, title, type, rate_cents) VALUES (?, ?, ?, ?, ?, ?, ?)',
        j.id, p.id, u.id, p.freelancer_id, title, j.budget_type, rate,
      );
      db.run("UPDATE proposals SET status = 'hired' WHERE id = ?", p.id);
      // A fixed-price job usually needs one freelancer; an hourly one may hire several. The client closes it when done.
      if (j.budget_type === 'fixed') db.run("UPDATE jobs SET status = 'in_progress' WHERE id = ?", j.id);
      const contract = db.get('SELECT * FROM contracts WHERE id = ?', id);
      svc.notify(p.freelancer_id, `Congratulations! ${u.name} hired you for "${title}".`, `/contracts/${id}`);
      milestones.forEach((m, i) => {
        const mid = db.run('INSERT INTO milestones (contract_id, title, amount_cents, due_date, created_by) VALUES (?, ?, ?, ?, ?)',
          id, m.title, m.amount, m.due, u.id).id;
        if (i === 0 && req.body.fund_first) svc.fundMilestone(db.get('SELECT * FROM milestones WHERE id = ?', mid), contract);
      });
      return id;
    });
    return { contract_id: contractId };
  }));
}
