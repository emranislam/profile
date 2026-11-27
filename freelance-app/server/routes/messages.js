import { h, fail, str, intId, requireUser } from '../lib.js';

export default function messageRoutes(api, { db, svc }) {
  function loadConv(req) {
    const u = requireUser(req);
    const c = db.get('SELECT * FROM conversations WHERE id = ?', intId(req.params.id));
    if (!c || (c.client_id !== u.id && c.freelancer_id !== u.id)) fail(404, 'Conversation not found.');
    return { u, c };
  }

  api.get('/conversations', h((req) => {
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
  api.post('/conversations', h((req) => {
    const u = requireUser(req);
    const otherId = intId(req.body.user_id, 'user');
    const jobId = req.body.job_id ? intId(req.body.job_id, 'job') : null;
    const o = db.get("SELECT * FROM users WHERE id = ? AND status = 'active'", otherId);
    if (!o) fail(404, 'User not found.');
    let clientId; let freelancerId;
    if (u.role === 'client' && o.role === 'freelancer') { clientId = u.id; freelancerId = o.id; }
    else if (u.role === 'freelancer' && o.role === 'client') {
      clientId = o.id; freelancerId = u.id;
      const ok = jobId && db.get(
        'SELECT 1 x FROM proposals p JOIN jobs j ON j.id = p.job_id WHERE p.job_id = ? AND p.freelancer_id = ? AND j.client_id = ?', jobId, u.id, o.id,
      );
      if (!ok) fail(403, 'You can message a client after sending a proposal to their job.');
    } else fail(400, 'Messages are between a client and a freelancer.');
    if (jobId && !db.get('SELECT 1 x FROM jobs WHERE id = ? AND client_id = ?', jobId, clientId)) fail(400, 'That job does not belong to this client.');
    const existing = db.get('SELECT id FROM conversations WHERE client_id = ? AND freelancer_id = ? AND ifnull(job_id, 0) = ?', clientId, freelancerId, jobId || 0);
    if (existing) return { id: existing.id };
    return { id: db.run('INSERT INTO conversations (client_id, freelancer_id, job_id) VALUES (?, ?, ?)', clientId, freelancerId, jobId).id };
  }));

  api.get('/conversations/:id/messages', h((req) => {
    const { u, c } = loadConv(req);
    const after = Number(req.query.after) || 0;
    const rows = db.all(
      'SELECT * FROM (SELECT * FROM messages WHERE conversation_id = ? AND id > ? ORDER BY id DESC LIMIT 200) ORDER BY id', c.id, after,
    );
    if (rows.length) {
      db.run(
        `INSERT INTO conversation_reads (conversation_id, user_id, last_read_id) VALUES (?, ?, ?)
         ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_id = max(last_read_id, excluded.last_read_id)`,
        c.id, u.id, rows[rows.length - 1].id,
      );
    }
    return rows;
  }));

  api.post('/conversations/:id/messages', h((req) => {
    const { u, c } = loadConv(req);
    const body = str(req.body.body, 'Message', { max: 5000 });
    const otherId = c.client_id === u.id ? c.freelancer_id : c.client_id;
    if (db.get('SELECT status FROM users WHERE id = ?', otherId).status !== 'active') fail(409, 'This user can no longer receive messages.');
    const id = db.tx(() => {
      const r = db.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', c.id, u.id, body);
      db.run("UPDATE conversations SET last_message_at = datetime('now') WHERE id = ?", c.id);
      db.run(
        `INSERT INTO conversation_reads (conversation_id, user_id, last_read_id) VALUES (?, ?, ?)
         ON CONFLICT (conversation_id, user_id) DO UPDATE SET last_read_id = excluded.last_read_id`, c.id, u.id, r.id,
      );
      // One notification per burst: only if the other person has no unread message from this conversation yet.
      const prevUnread = db.get(
        `SELECT count(*) n FROM messages WHERE conversation_id = ? AND sender_id = ? AND id < ?
           AND id > ifnull((SELECT last_read_id FROM conversation_reads WHERE conversation_id = ? AND user_id = ?), 0)`,
        c.id, u.id, r.id, c.id, otherId,
      ).n;
      if (!prevUnread) svc.notify(otherId, `New message from ${u.name}.`, `/messages/${c.id}`);
      return r.id;
    });
    return db.get('SELECT * FROM messages WHERE id = ?', id);
  }));
}
