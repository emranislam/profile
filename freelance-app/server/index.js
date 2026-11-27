import { openDb, now } from './db.js';
import { createApp, loadConfig } from './app.js';
import { scheduleBackups } from './backup.js';

const config = loadConfig();
const db = await openDb();
const app = await createApp({ db, config });

// Clear expired sessions once an hour.
setInterval(() => db.run('DELETE FROM sessions WHERE expires_at <= ?', now()).catch(() => {}), 3600_000).unref();
scheduleBackups(db, config);

const port = Number(process.env.PORT || 3000);
// HOST=127.0.0.1 behind nginx so the app is reachable only through the web server.
const host = process.env.HOST || '0.0.0.0';
app.listen(port, host, () => {
  console.log(`${config.siteName} running at http://${host === '0.0.0.0' ? 'localhost' : host}:${port} (database: ${db.dialect})`);
  if (config.demoPayments) console.log('Demo payments are ON (deposits add money without a real payment). Set DEMO_PAYMENTS=false for real use.');
  if (!config.adminEmail) console.log('No admin yet: set ADMIN_EMAIL and ADMIN_PASSWORD, or run `npm run seed` for demo accounts.');
});
