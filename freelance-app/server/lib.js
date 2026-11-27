import crypto from 'node:crypto';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

// Wraps a route so thrown errors (and rejected promises) reach the error handler.
export const h = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res, next);
    if (out && typeof out.then === 'function') out.then((v) => v !== undefined && !res.headersSent && res.json(v), next);
    else if (out !== undefined && !res.headersSent) res.json(out);
  } catch (e) {
    next(e);
  }
};

// ---------- passwords & sessions ----------
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16).toString('hex');
  const key = crypto.scryptSync(pw, salt, 64).toString('hex');
  return `scrypt$${salt}$${key}`;
}
export function checkPassword(pw, stored) {
  const [, salt, key] = String(stored).split('$');
  if (!salt || !key) return false;
  const a = Buffer.from(key, 'hex');
  const b = crypto.scryptSync(pw, salt, 64);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export const newToken = () => crypto.randomBytes(32).toString('base64url');

// ---------- input validation ----------
export function str(v, name, { min = 0, max = 5000, required = true } = {}) {
  const s = typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim();
  if (required && s.length < Math.max(min, 1)) fail(400, `${name} is required${min > 1 ? ` (at least ${min} characters)` : ''}.`);
  if (s.length > max) fail(400, `${name} is too long (max ${max} characters).`);
  return s;
}
export function oneOf(v, name, options) {
  if (!options.includes(v)) fail(400, `${name} must be one of: ${options.join(', ')}.`);
  return v;
}
// Dollars (number or string like "12.50") -> cents. Must be positive unless allowZero.
export function money(v, name, { allowZero = false, max = 1_000_000 } = {}) {
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0)) fail(400, `${name} must be a positive amount.`);
  if (n > max) fail(400, `${name} is too large.`);
  return Math.round(n * 100);
}
export function intId(v, name = 'id') {
  const n = Number(v);
  if (!Number.isInteger(n) || n <= 0) fail(400, `Invalid ${name}.`);
  return n;
}
export function skillList(v) {
  const arr = Array.isArray(v) ? v : typeof v === 'string' ? v.split(',') : [];
  const out = [...new Set(arr.map((s) => String(s).trim()).filter(Boolean))];
  if (out.length > 20) fail(400, 'At most 20 skills.');
  if (out.some((s) => s.length > 40)) fail(400, 'Each skill must be at most 40 characters.');
  return out;
}
export function urlOrEmpty(v, name) {
  const s = str(v, name, { required: false, max: 500 });
  if (s && !/^https?:\/\//i.test(s)) fail(400, `${name} must start with http:// or https://`);
  return s;
}

export const fmt = (cents) => `$${(cents / 100).toFixed(2)}`;

export const CATEGORIES = [
  'Web Development', 'Mobile Development', 'Design & Creative', 'Writing & Translation',
  'Sales & Marketing', 'Data Science & Analytics', 'Admin & Customer Support',
  'Engineering & Architecture', 'Accounting & Finance', 'Video & Animation', 'Teaching & Tutoring', 'Other',
];

// Public view of a user (never includes password hash, email or balance).
export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id, name: u.name, role: u.role, title: u.title, bio: u.bio,
    skills: JSON.parse(u.skills || '[]'), hourly_rate_cents: u.hourly_rate_cents,
    country: u.country, company: u.company, avatar_url: u.avatar_url, status: u.status, created_at: u.created_at,
  };
}
export function selfUser(u) {
  return { ...publicUser(u), email: u.email, balance_cents: u.balance_cents };
}

// ---------- route guards ----------
export function requireUser(req) {
  if (!req.user) fail(401, 'Please log in.');
  return req.user;
}
export function requireRole(req, ...roles) {
  const u = requireUser(req);
  if (!roles.includes(u.role)) fail(403, `Only ${roles.join(' or ')} accounts can do this.`);
  return u;
}
export function page(req, size = 20) {
  const p = Math.max(1, Math.min(1000, parseInt(req.query.page, 10) || 1));
  return { limit: size, offset: (p - 1) * size, page: p };
}
