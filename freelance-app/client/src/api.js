export class ApiError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

async function call(method, url, body) {
  const r = await fetch(`/api${url}`, {
    method,
    headers: body !== undefined ? { 'Content-Type': 'application/json' } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || `Request failed (${r.status})`);
  return data;
}

export const api = {
  get: (url) => call('GET', url),
  post: (url, body = {}) => call('POST', url, body),
  put: (url, body = {}) => call('PUT', url, body),
  del: (url) => call('DELETE', url, {}),
};

export const money = (cents) =>
  `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: cents % 100 ? 2 : 0, maximumFractionDigits: 2 })}`;

export const budget = (j) => {
  const unit = j.budget_type === 'hourly' ? '/hr' : '';
  return j.budget_min_cents === j.budget_max_cents
    ? `${money(j.budget_min_cents)}${unit}`
    : `${money(j.budget_min_cents)}–${money(j.budget_max_cents)}${unit}`;
};

// SQLite datetimes are UTC without a zone marker.
export const toDate = (s) => new Date(String(s).includes('T') ? s : `${String(s).replace(' ', 'T')}Z`);

export function ago(s) {
  const sec = Math.max(0, (Date.now() - toDate(s).getTime()) / 1000);
  if (sec < 60) return 'just now';
  const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
  for (const [name, n] of units) {
    const v = Math.floor(sec / n);
    if (v >= 1) return `${v} ${name}${v > 1 ? 's' : ''} ago`;
  }
  return 'just now';
}

export const date = (s) => toDate(s).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
