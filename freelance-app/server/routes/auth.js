import { now } from '../db.js';
import { CATEGORIES, h, fail, str, oneOf, hashPassword, checkPassword, newToken, selfUser, requireUser } from '../lib.js';

const SESSION_DAYS = 30;

// Simple in-memory limiter for login/signup attempts per IP.
const attempts = new Map();
function limit(req, max = 20, windowMs = 15 * 60 * 1000) {
  const key = req.ip;
  const now = Date.now();
  const a = attempts.get(key)?.filter((t) => now - t < windowMs) || [];
  if (a.length >= max) fail(429, 'Too many attempts. Please wait a few minutes and try again.');
  a.push(now);
  attempts.set(key, a);
}

export default function authRoutes(api, { db, config }) {
  async function startSession(res, userId) {
    const token = newToken();
    await db.run('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)', token, userId, now(SESSION_DAYS * 86400));
    res.cookie('sid', token, {
      httpOnly: true, sameSite: 'lax', secure: config.secureCookies, maxAge: SESSION_DAYS * 864e5, path: '/',
    });
  }

  api.post('/auth/signup', h(async (req, res) => {
    limit(req);
    const name = str(req.body.name, 'Name', { min: 2, max: 80 });
    const email = str(req.body.email, 'Email', { max: 200 }).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fail(400, 'Please enter a valid email address.');
    const password = String(req.body.password || '');
    if (password.length < 8) fail(400, 'Password must be at least 8 characters.');
    if (password.length > 200) fail(400, 'Password is too long.');
    const role = oneOf(req.body.role, 'Account type', ['client', 'freelancer']);
    if (await db.get('SELECT id FROM users WHERE email = ?', email)) fail(409, 'An account with this email already exists.');
    const { id } = await db.run('INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, ?, ?)', email, hashPassword(password), name, role);
    await startSession(res, id);
    return { user: selfUser(await db.get('SELECT * FROM users WHERE id = ?', id)) };
  }));

  api.post('/auth/login', h(async (req, res) => {
    limit(req);
    const email = str(req.body.email, 'Email').toLowerCase();
    const user = await db.get('SELECT * FROM users WHERE email = ?', email);
    if (!user || !checkPassword(String(req.body.password || ''), user.password_hash)) fail(401, 'Wrong email or password.');
    if (user.status !== 'active') fail(403, 'This account is suspended. Please contact support.');
    await startSession(res, user.id);
    return { user: selfUser(user) };
  }));

  api.post('/auth/logout', h(async (req, res) => {
    if (req.sessionToken) await db.run('DELETE FROM sessions WHERE token = ?', req.sessionToken);
    res.clearCookie('sid', { path: '/' });
    return { ok: true };
  }));

  api.get('/auth/me', h(async (req) => {
    if (!req.user) return { user: null };
    const u = req.user;
    const unreadNotifications = (await db.get('SELECT count(*) n FROM notifications WHERE user_id = ? AND is_read = 0', u.id)).n;
    const unreadMessages = (await db.get(
      `SELECT count(*) n FROM messages m JOIN conversations c ON c.id = m.conversation_id
       LEFT JOIN conversation_reads r ON r.conversation_id = c.id AND r.user_id = ?
       WHERE (c.client_id = ? OR c.freelancer_id = ?) AND m.sender_id != ? AND m.id > ifnull(r.last_read_id, 0)`,
      u.id, u.id, u.id, u.id,
    )).n;
    return { user: selfUser(u), unreadNotifications, unreadMessages };
  }));

  api.put('/auth/password', h(async (req) => {
    const u = requireUser(req);
    if (!checkPassword(String(req.body.current || ''), u.password_hash)) fail(400, 'Current password is wrong.');
    const pw = String(req.body.password || '');
    if (pw.length < 8) fail(400, 'New password must be at least 8 characters.');
    await db.run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(pw), u.id);
    await db.run('DELETE FROM sessions WHERE user_id = ? AND token != ?', u.id, req.sessionToken);
    return { ok: true };
  }));

  api.get('/meta', h(async () => ({
    siteName: config.siteName,
    categories: CATEGORIES,
    feePercent: config.feePercent,
    minWithdrawalCents: config.minWithdrawalCents,
    payments: {
      demo: config.demoPayments,
      stripe: Boolean(config.stripeSecretKey),
      manual: config.manualAccounts,
    },
  })));
}
