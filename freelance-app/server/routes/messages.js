import { h, fail, str, intId, requireUser } from '../lib.js';

export default function messageRoutes(api, { db, svc }) {
  // Remember how far a user has read a conversation (never moves backwards). Works on SQLite and MySQL.
  async function markRead(convId, userId, lastId) {
    const r = await db.run('UPDATE conversation_reads SET last_read_id = ? WHERE conversation_id = ? AND user_id = ? AND last_read_id < ?',
      lastId, convId, userId, lastId);
    if (r.changes) return;
    try {
      await db.run('INSERT INTO conversation_reads (conversation_id, user_id, last_read_id) VALUES (?, ?, ?)', convId, userId, lastId);
    } catch (e) {
      if (!db.isDuplicate(e)) throw e; // row exists and is already at or past lastId
    }
  }

  async function loadConv(req) {
    const u = requireUser(req);
    const c = await db.get('SELECT * FROM conversations WHERE id = ?', intId(req.params.id));
    if (!c || (c.client_id !== u.id && c.freelancer_id !== u.id)) fail(404, 'Conversation not found.');
    return { u, c };
  }

  api.get('/conversations', h(async (req) => {
    const u = requireUser(req);
    return db.all(
      `SELECT c.*, o.id other_id, o.name other_name, o.avatar_url other_avatar, o.title other_title, j.title job_title,
         (SELECT body FROM messages WHERE conversation_id = c.id ORDER BY id DESC LIMIT 1) last_body,
         (SELECT count(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id != ?
            AND m.id > ifnull((SELECT last_read_id FROM conversation_reads WHERE conversation_id = c.id AND user_id = ?), 0)) unread
       FROM conversations c
       JOIN users o ON o.id = CASE WHEN c.client_id = ? THEN c.freelancer_id ELSE c.client_id END
       LEFT JOIN jobs j ON j.id = c.job_id
       WHERE c.client_id = ? OR c.freelancer_id = ? ORDER BY c.last_message_at DESC, c.id DESC`,
      u.id, u.id, u.id, u.id, u.id,
    );
  }));

  // Find or start a conversation. Clients may write to any freelancer; a freelancer may write to a client
  // only about a job they sent a proposal to (keeps out spam).
  api.post('/conversations', h(async (req) => {
    const u = requireUser(req);
    const otherId = intId(req.body.user_id, 'user');
    const jobId = req.body.job_id ? intId(req.body.job_id, 'job') : null;
    const o = await db.get("SELECT * FROM users WHERE id = ? AND status = 'active'", otherId);
    if (!o) fail(404, 'User not found.');
    let clientId; let freelancerId;
    if (u.role === 'client' && o.role === 'freelancer') { clientId = u.id; freelancerId = o.id; }
    else if (u.role === 'freelancer' && o.role === 'client') {
      clientId = o.id; freelancerId = u.id;
      const ok = jobId && await db.get(
        'SELECT 1 x FROM proposals p JOIN jobs j ON j.id = p.job_id WHERE p.job_id = ? AND p.freelancer_id = ? AND j.client_id = ?', jobId, u.id, o.id,
      );
      if (!ok) fail(403, 'You can message a client after sending a proposal to their job.');
    } else fail(400, 'Messages are between a client and a freelancer.');
    if (jobId && !await db.get('SELECT 1 x FROM jobs WHERE id = ? AND client_id = ?', jobId, clientId)) fail(400, 'That job does not belong to this client.');
    const find = () => db.get('SELECT id FROM conversations WHERE client_id = ? AND freelancer_id = ? AND job_key = ?', clientId, freelancerId, jobId || 0);
    const existing = await find();
    if (existing) return { id: existing.id };
    try {
      return { id: (await db.run('INSERT INTO conversations (client_id, freelancer_id, job_id, job_key) VALUES (?, ?, ?, ?)', clientId, freelancerId, jobId, jobId || 0)).id };
    } catch (e) {
      if (!db.isDuplicate(e)) throw e;
      return { id: (await find()).id }; // created by a parallel request
    }
  }));

  api.get('/conversations/:id/messages', h(async (req) => {
    const { u, c } = await loadConv(req);
    const after = Number(req.query.after) || 0;
    const rows = await db.all(
      'SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id DESC LIMIT 200) t ORDER BY id', c.id, after,
    );
    if (rows.length) await markRead(c.id, u.id, rows[rows.length - 1].id);
    return rows;
  }));

  api.post('/conversations/:id/messages', h(async (req) => {
    const { u, c } = await loadConv(req);
    const body = str(req.body.body, 'Message', { max: 5000 });
    const otherId = c.client_id === u.id ? c.freelancer_id : c.client_id;
    if ((await db.get('SELECT status FROM users WHERE id = ?', otherId)).status !== 'active') fail(409, 'This user can no longer receive messages.');
    const id = await db.tx(async () => {
      const r = await db.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', c.id, u.id, body);
      await db.run("UPDATE conversations SET last_message_at = CURRENT_TIMESTAMP WHERE id = ?", c.id);
      await markRead(c.id, u.id, r.id);
      // One notification per burst: only if the other person has no unread message from this conversation yet.
      const prevUnread = (await db.get(
        `SELECT count(*) n FROM messages WHERE conversation_id = ? AND sender_id = ? AND id < ?
           AND id > ifnull((SELECT last_read_id FROM conversation_reads WHERE conversation_id = ? AND user_id = ?), 0)`,
        c.id, u.id, r.id, c.id, otherId,
      )).n;
      if (!prevUnread) await svc.notify(otherId, `New message from ${u.name}.`, `/messages/${c.id}`);
      return r.id;
    });
    return await db.get('SELECT * FROM messages WHERE id = ?', id);
  }));
}
