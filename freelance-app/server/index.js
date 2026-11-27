import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDb } from './db.js';
import { createApp, loadConfig } from './app.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig();
const db = openDb(process.env.DATABASE_FILE || path.join(here, '..', 'data', 'workbridge.db'));
const app = createApp({ db, config });

// Clear expired sessions once an hour.
setInterval(() => db.run("DELETE FROM sessions WHERE expires_at <= datetime('now')"), 3600_000).unref();

const port = Number(process.env.PORT || 3000);
app.listen(port, () => {
  console.log(`${config.siteName} running at http://localhost:${port}`);
  if (config.demoPayments) console.log('Demo payments are ON (deposits add money without a real payment). Set DEMO_PAYMENTS=false for real use.');
  if (!config.adminEmail) console.log('No admin yet: set ADMIN_EMAIL and ADMIN_PASSWORD, or run `npm run seed` for demo accounts.');
});
