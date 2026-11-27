import { h, fail, str, money, intId, skillList, urlOrEmpty, publicUser, selfUser, requireUser, page } from '../lib.js';

export async function userStats(db, userId) {
  const r = await db.get('SELECT round(avg(rating), 2) avg, count(*) n FROM reviews WHERE reviewee_id = ?', userId);
  const c = await db.get(
    `SELECT count(*) total, sum(status = 'completed') completed, sum(status = 'active') active
     FROM contracts WHERE client_id = ? OR freelancer_id = ?`, userId, userId,
  );
  const earned = (await db.get("SELECT ifnull(sum(amount_cents), 0) s FROM transactions WHERE user_id = ? AND type = 'earning'", userId)).s;
  const spent = (await db.get(
    `SELECT ifnull(sum(m.amount_cents), 0) s FROM milestones m JOIN contracts k ON k.id = m.contract_id
     WHERE k.client_id = ? AND m.status = 'released'`, userId,
  )).s;
  const jobsPosted = (await db.get('SELECT count(*) n FROM jobs WHERE client_id = ?', userId)).n;
  return {
    rating: r.avg, reviews: r.n, contracts: c.total, completed: c.completed || 0, active: c.active || 0,
    earned_cents: earned, spent_cents: spent, jobs_posted: jobsPosted,
  };
}

export default function peopleRoutes(api, { db }) {
  // Talent search.
  api.get('/freelancers', h(async (req) => {
    const { limit, offset, page: p } = page(req, 12);
    const where = ["u.role = 'freelancer'", "u.status = 'active'"];
    const params = [];
    if (req.query.q) {
      where.push('(u.name LIKE ? OR u.title LIKE ? OR u.bio LIKE ? OR u.skills LIKE ?)');
      const q = `%${String(req.query.q).slice(0, 100)}%`;
      params.push(q, q, q, q);
    }
    if (req.query.skill) { where.push('u.skills LIKE ?'); params.push(`%"${String(req.query.skill).slice(0, 40)}"%`); }
    if (req.query.max_rate) { where.push('u.hourly_rate_cents <= ?'); params.push(Math.round(Number(req.query.max_rate) * 100) || 0); }
    if (req.query.min_rate) { where.push('u.hourly_rate_cents >= ?'); params.push(Math.round(Number(req.query.min_rate) * 100) || 0); }
    const sql = `FROM users u LEFT JOIN (SELECT reviewee_id, avg(rating) avg_rating, count(*) n FROM reviews GROUP BY reviewee_id) r
                 ON r.reviewee_id = u.id WHERE ${where.join(' AND ')}`;
    const total = (await db.get(`SELECT count(*) n ${sql}`, ...params)).n;
    const rows = await db.all(
      `SELECT u.*, round(r.avg_rating, 2) rating, ifnull(r.n, 0) reviews ${sql}
       ORDER BY (u.title != '') DESC, ifnull(r.avg_rating, 0) DESC, r.n DESC, u.id DESC LIMIT ? OFFSET ?`,
      ...params, limit, offset,
    );
    return { total, page: p, pages: Math.ceil(total / limit), items: rows.map((u) => ({ ...publicUser(u), rating: u.rating, reviews: u.reviews })) };
  }));

  api.get('/users/:id', h(async (req) => {
    const u = await db.get("SELECT * FROM users WHERE id = ? AND role != 'admin'", intId(req.params.id));
    if (!u || (u.status !== 'active' && req.user?.role !== 'admin')) fail(404, 'User not found.');
    const portfolio = await db.all('SELECT * FROM portfolio_items WHERE user_id = ? ORDER BY id DESC', u.id);
    const reviews = await db.all(
      `SELECT r.*, u.name reviewer_name, k.title contract_title FROM reviews r
       JOIN users u ON u.id = r.reviewer_id JOIN contracts k ON k.id = r.contract_id
       WHERE r.reviewee_id = ? ORDER BY r.id DESC LIMIT 50`, u.id,
    );
    const openJobs = u.role === 'client'
      ? await db.all("SELECT id, title, budget_type, budget_min_cents, budget_max_cents, created_at FROM jobs WHERE client_id = ? AND status = 'open' ORDER BY id DESC LIMIT 10", u.id)
      : [];
    return { user: publicUser(u), stats: await userStats(db, u.id), portfolio, reviews, openJobs };
  }));

  api.put('/me/profile', h(async (req) => {
    const u = requireUser(req);
    const b = req.body;
    const name = str(b.name, 'Name', { min: 2, max: 80 });
    const title = str(b.title, 'Professional title', { required: false, max: 120 });
    const bio = str(b.bio, 'Bio', { required: false, max: 5000 });
    const country = str(b.country, 'Country', { required: false, max: 60 });
    const company = str(b.company, 'Company', { required: false, max: 120 });
    const avatar = urlOrEmpty(b.avatar_url, 'Photo URL');
    const skills = skillList(b.skills);
    const rate = b.hourly_rate === '' || b.hourly_rate == null ? 0 : money(b.hourly_rate, 'Hourly rate', { allowZero: true, max: 10000 });
    await db.run(
      'UPDATE users SET name = ?, title = ?, bio = ?, country = ?, company = ?, avatar_url = ?, skills = ?, hourly_rate_cents = ? WHERE id = ?',
      name, title, bio, country, company, avatar, JSON.stringify(skills), rate, u.id,
    );
    return { user: selfUser(await db.get('SELECT * FROM users WHERE id = ?', u.id)) };
  }));

  api.post('/me/portfolio', h(async (req) => {
    const u = requireUser(req);
    if ((await db.get('SELECT count(*) n FROM portfolio_items WHERE user_id = ?', u.id)).n >= 30) fail(400, 'At most 30 portfolio items.');
    const title = str(req.body.title, 'Title', { max: 120 });
    const description = str(req.body.description, 'Description', { required: false, max: 2000 });
    const url = urlOrEmpty(req.body.url, 'Link');
    const { id } = await db.run('INSERT INTO portfolio_items (user_id, title, description, url) VALUES (?, ?, ?, ?)', u.id, title, description, url);
    return await db.get('SELECT * FROM portfolio_items WHERE id = ?', id);
  }));

  api.delete('/me/portfolio/:id', h(async (req) => {
    const u = requireUser(req);
    const r = await db.run('DELETE FROM portfolio_items WHERE id = ? AND user_id = ?', intId(req.params.id), u.id);
    if (!r.changes) fail(404, 'Not found.');
    return { ok: true };
  }));

  api.get('/notifications', h(async (req) => {
    const u = requireUser(req);
    return db.all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 50', u.id);
  }));
  api.post('/notifications/read-all', h(async (req) => {
    const u = requireUser(req);
    await db.run('UPDATE notifications SET is_read = 1 WHERE user_id = ?', u.id);
    return { ok: true };
  }));
}
