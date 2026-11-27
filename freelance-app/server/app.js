import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { HttpError, hashPassword } from './lib.js';
import { now } from './db.js';
import { loadConfig } from './config.js';
import { makeServices } from './services.js';
import authRoutes from './routes/auth.js';
import peopleRoutes from './routes/people.js';
import jobRoutes from './routes/jobs.js';
import contractRoutes from './routes/contracts.js';
import messageRoutes from './routes/messages.js';
import walletRoutes from './routes/wallet.js';
import adminRoutes from './routes/admin.js';

const here = path.dirname(fileURLToPath(import.meta.url));

export { loadConfig };

export async function createApp({ db, config }) {
  const svc = makeServices(db, config);
  const ctx = { db, config, svc };

  // First admin account from environment variables.
  if (config.adminEmail && config.adminPassword && !(await db.get('SELECT id FROM users WHERE email = ?', config.adminEmail))) {
    await db.run("INSERT INTO users (email, password_hash, name, role) VALUES (?, ?, 'Administrator', 'admin')",
      config.adminEmail, hashPassword(config.adminPassword));
  }

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'DENY');
    res.set('Referrer-Policy', 'same-origin');
    next();
  });

  // Stripe needs the raw body to check its signature, so this route is mounted before the JSON parser.
  walletRoutes.webhook(app, ctx);

  app.use(express.json({ limit: '200kb' }));

  // Session from cookie.
  app.use(async (req, res, next) => {
    try {
      const m = /(?:^|;\s*)sid=([^;]+)/.exec(req.headers.cookie || '');
      req.user = null;
      if (m && req.path.startsWith('/api/')) {
        const token = decodeURIComponent(m[1]).slice(0, 64);
        const row = await db.get(
          'SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > ?', token, now(),
        );
        if (row && row.status === 'active') req.user = row;
        req.sessionToken = token;
      }
      next();
    } catch (e) {
      next(e);
    }
  });

  // CSRF protection: state-changing API calls must be JSON (a cross-site form cannot send that without CORS approval).
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && !req.is('application/json')) {
      return res.status(415).json({ error: 'Requests must be sent as JSON.' });
    }
    next();
  });

  const api = express.Router();
  authRoutes(api, ctx);
  peopleRoutes(api, ctx);
  jobRoutes(api, ctx);
  contractRoutes(api, ctx);
  messageRoutes(api, ctx);
  walletRoutes(api, ctx);
  adminRoutes(api, ctx);
  api.use((req, res) => res.status(404).json({ error: 'Not found.' }));
  app.use('/api', api);

  // Front end (built into ../public by `npm run build`). Every other path returns index.html.
  const pub = path.join(here, '..', 'public');
  app.use(express.static(pub, { index: false, maxAge: '1h' }));
  app.get('*', (req, res) => {
    const index = path.join(pub, 'index.html');
    if (fs.existsSync(index)) res.sendFile(index);
    else res.status(503).send('Front end not built yet. Run: npm run build');
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    console.error(err);
    res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}
