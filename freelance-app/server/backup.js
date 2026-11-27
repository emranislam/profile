// Backups that work the same on SQLite and MySQL: every table is exported to JSON, gzipped, and
// (when BACKUP_PASSWORD is set) encrypted with AES-256-GCM. Restore reads all three forms.
//
// Command line:
//   node server/backup.js create [folder]       write a backup file (default: ./backups)
//   node server/backup.js restore <file>        load a backup into an EMPTY database
//   node server/backup.js email                 make a backup now and email it (tests SMTP settings)
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { TABLES, openDb, now } from './db.js';

const MAGIC = Buffer.from('WBENC1');

export async function dump(db) {
  const tables = {};
  for (const t of TABLES) tables[t] = await db.all(`SELECT * FROM ${t}`);
  return { format: 'workbridge-backup', version: 1, created_at: now(), source: db.dialect, tables };
}

export function pack(data, password = '') {
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(data)));
  if (!password) return { buffer: gz, ext: 'json.gz' };
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(password, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(gz), c.final()]);
  return { buffer: Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body]), ext: 'json.gz.enc' };
}

export function unpack(buf, password = '') {
  let b = buf;
  if (b.subarray(0, MAGIC.length).equals(MAGIC)) {
    if (!password) throw new Error('This backup is encrypted. Set BACKUP_PASSWORD to the password used when it was made.');
    const salt = b.subarray(6, 22); const iv = b.subarray(22, 34); const tag = b.subarray(34, 50);
    const d = crypto.createDecipheriv('aes-256-gcm', crypto.scryptSync(password, salt, 32), iv);
    d.setAuthTag(tag);
    try { b = Buffer.concat([d.update(b.subarray(50)), d.final()]); } catch { throw new Error('Wrong BACKUP_PASSWORD (or the file is damaged).'); }
  }
  if (b[0] === 0x1f && b[1] === 0x8b) b = zlib.gunzipSync(b);
  const data = JSON.parse(b.toString('utf8'));
  if (data.format !== 'workbridge-backup') throw new Error('Not a WorkBridge backup file.');
  return data;
}

// Loads a backup into an empty database, all in one transaction (all or nothing).
export async function restore(db, data) {
  const users = await db.get('SELECT count(*) n FROM users');
  if (Number(users.n) > 0) throw new Error('The database is not empty. Restore only into a new, empty database.');
  let rows = 0;
  await db.tx(async () => {
    for (const t of TABLES) {
      for (const r of data.tables[t] || []) {
        const cols = Object.keys(r);
        await db.run(`INSERT INTO ${t} (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, ...cols.map((c) => r[c]));
        rows++;
      }
    }
  });
  return rows;
}

export const fileName = (ext) => `workbridge-${now().replace(/[: ]/g, '-')}.${ext}`;

export async function emailBackup(config, { buffer, ext }, summary) {
  const s = config.smtp;
  if (!s.host || !s.to) throw new Error('Email is not set up (SMTP_HOST, SMTP_USER, SMTP_PASSWORD, BACKUP_EMAIL_TO).');
  const nodemailer = (await import('nodemailer')).default;
  const t = nodemailer.createTransport({ host: s.host, port: s.port, secure: s.port === 465, auth: { user: s.user, pass: s.password } });
  await t.sendMail({
    from: s.from || s.user,
    to: s.to,
    subject: `${config.siteName} backup ${now().slice(0, 10)}`,
    text: `Automatic database backup.\n\n${summary}\n\nKeep this email. To restore, see deploy/HOSTINGER-UNLIMITED.md (section: restore).`,
    attachments: [{ filename: fileName(ext), content: buffer }],
  });
}

export function summarize(data) {
  const t = data.tables;
  const bal = t.users.reduce((s, u) => s + Number(u.balance_cents), 0);
  return `Users: ${t.users.length}, jobs: ${t.jobs.length}, contracts: ${t.contracts.length}, ledger rows: ${t.transactions.length}, wallets total: $${(bal / 100).toFixed(2)}`;
}

async function setState(db, k, v) {
  const r = await db.run('UPDATE app_state SET v = ? WHERE k = ?', v, k);
  if (!r.changes) {
    try { await db.run('INSERT INTO app_state (k, v) VALUES (?, ?)', k, v); } catch (e) { if (!db.isDuplicate(e)) throw e; }
  }
}
export async function getState(db, k) {
  return (await db.get('SELECT v FROM app_state WHERE k = ?', k))?.v || '';
}

// Makes one backup: saves it to BACKUP_DIR (if set) and emails it (if SMTP is set). Records the result.
export async function runBackup(db, config) {
  const data = await dump(db);
  const packed = pack(data, config.backupPassword);
  const done = [];
  if (config.backupDir) {
    fs.mkdirSync(config.backupDir, { recursive: true });
    fs.writeFileSync(path.join(config.backupDir, fileName(packed.ext)), packed.buffer);
    const old = fs.readdirSync(config.backupDir).filter((f) => f.startsWith('workbridge-')).sort().reverse().slice(config.backupKeep);
    for (const f of old) fs.unlinkSync(path.join(config.backupDir, f));
    done.push('saved');
  }
  if (config.smtp.host && config.smtp.to) {
    await emailBackup(config, packed, summarize(data));
    done.push('emailed');
  }
  await setState(db, 'last_backup', JSON.stringify({ at: now(), ok: true, done, size: packed.buffer.length }));
  return done;
}

// Runs once a day at BACKUP_HOUR_UTC from inside the server, so no cron job is needed.
export function scheduleBackups(db, config, log = console) {
  if (!config.backupDir && !(config.smtp.host && config.smtp.to)) return null;
  const tick = async () => {
    try {
      const last = JSON.parse((await getState(db, 'last_backup')) || '{}');
      const today = now().slice(0, 10);
      const hour = new Date().getUTCHours();
      if (hour >= config.backupHourUtc && (last.at || '').slice(0, 10) !== today) {
        const done = await runBackup(db, config);
        log.log(`Backup done (${done.join(', ')}).`);
      }
    } catch (e) {
      log.error('Backup failed:', e.message);
      await setState(db, 'last_backup', JSON.stringify({ at: now(), ok: false, error: e.message })).catch(() => {});
    }
  };
  const t = setInterval(tick, 10 * 60 * 1000);
  t.unref();
  setTimeout(tick, 30 * 1000).unref();
  return t;
}

// ---------------------------------------------------------------- command line
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { loadConfig } = await import('./config.js');
  const config = loadConfig();
  const [cmd, arg] = process.argv.slice(2);
  const db = await openDb();
  try {
    if (cmd === 'create') {
      const data = await dump(db);
      const packed = pack(data, config.backupPassword);
      const dir = arg || 'backups';
      fs.mkdirSync(dir, { recursive: true });
      const file = path.join(dir, fileName(packed.ext));
      fs.writeFileSync(file, packed.buffer);
      console.log(`Backup written: ${file}\n${summarize(data)}`);
    } else if (cmd === 'restore') {
      if (!arg) throw new Error('Usage: node server/backup.js restore <file>');
      const data = unpack(fs.readFileSync(arg), config.backupPassword);
      const rows = await restore(db, data);
      console.log(`Restored ${rows} rows from ${data.created_at} UTC.\n${summarize(data)}`);
    } else if (cmd === 'email') {
      const data = await dump(db);
      await emailBackup(config, pack(data, config.backupPassword), summarize(data));
      console.log(`Backup emailed to ${config.smtp.to}.`);
    } else {
      console.log('Usage: node server/backup.js create [folder] | restore <file> | email');
    }
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  } finally {
    await db.close();
  }
}
