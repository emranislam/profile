// Database layer with two drivers and one async interface:
//   - MySQL / MariaDB  (production, e.g. Hostinger) — chosen when DATABASE_URL or DB_HOST is set
//   - SQLite (node:sqlite, built into Node 22.13+) — zero-setup for local development and tests
// Queries are written in SQL that both understand. Times are passed in as parameters from now(),
// always UTC "YYYY-MM-DD HH:MM:SS". All money is integer cents.
import fs from 'node:fs';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';

// Tables in dependency order (used for create, backup and restore).
export const TABLES = [
  'users', 'sessions', 'portfolio_items', 'jobs', 'saved_jobs', 'proposals', 'contracts', 'milestones',
  'transactions', 'payments', 'withdrawals', 'conversations', 'messages', 'conversation_reads',
  'reviews', 'notifications', 'disputes', 'app_state',
];

export const now = (offsetSeconds = 0) => new Date(Date.now() + offsetSeconds * 1000).toISOString().slice(0, 19).replace('T', ' ');

// ---------------------------------------------------------------- schema
// Column types per dialect: {sqlite, mysql}
const T = {
  id: { sqlite: 'INTEGER PRIMARY KEY', mysql: 'INT AUTO_INCREMENT PRIMARY KEY' },
  int: { sqlite: 'INTEGER', mysql: 'INT' },
  money: { sqlite: 'INTEGER', mysql: 'BIGINT' },
  time: { sqlite: 'TEXT', mysql: 'DATETIME' },
  str: (n) => ({ sqlite: 'TEXT', mysql: `VARCHAR(${n})` }),
};

function schema(d) {
  const t = (x) => x[d];
  const s = (n) => t(T.str(n));
  const created = `created_at ${t(T.time)} NOT NULL DEFAULT CURRENT_TIMESTAMP`;
  const fk = (col, ref, extra = '') => `FOREIGN KEY (${col}) REFERENCES ${ref}(id)${extra}`;
  const tail = d === 'mysql' ? ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci' : '';
  const nocase = d === 'sqlite' ? ' COLLATE NOCASE' : '';
  return [
    `CREATE TABLE IF NOT EXISTS users (
      id ${t(T.id)},
      email ${s(200)} NOT NULL${nocase},
      password_hash ${s(200)} NOT NULL,
      name ${s(80)} NOT NULL,
      role ${s(20)} NOT NULL CHECK (role IN ('client','freelancer','admin')),
      title ${s(120)} NOT NULL DEFAULT '',
      bio ${s(5000)} NOT NULL DEFAULT '',
      skills ${s(2000)} NOT NULL DEFAULT '[]',
      hourly_rate_cents ${t(T.money)} NOT NULL DEFAULT 0,
      country ${s(60)} NOT NULL DEFAULT '',
      company ${s(120)} NOT NULL DEFAULT '',
      avatar_url ${s(500)} NOT NULL DEFAULT '',
      balance_cents ${t(T.money)} NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
      status ${s(20)} NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
      ${created},
      UNIQUE (email)
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS sessions (
      token ${s(64)} NOT NULL PRIMARY KEY,
      user_id ${t(T.int)} NOT NULL,
      expires_at ${t(T.time)} NOT NULL,
      ${fk('user_id', 'users', ' ON DELETE CASCADE')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS portfolio_items (
      id ${t(T.id)},
      user_id ${t(T.int)} NOT NULL,
      title ${s(120)} NOT NULL,
      description ${s(2000)} NOT NULL DEFAULT '',
      url ${s(500)} NOT NULL DEFAULT '',
      ${created},
      ${fk('user_id', 'users', ' ON DELETE CASCADE')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS jobs (
      id ${t(T.id)},
      client_id ${t(T.int)} NOT NULL,
      title ${s(150)} NOT NULL,
      description ${s(10000)} NOT NULL,
      category ${s(60)} NOT NULL,
      skills ${s(2000)} NOT NULL DEFAULT '[]',
      budget_type ${s(10)} NOT NULL CHECK (budget_type IN ('fixed','hourly')),
      budget_min_cents ${t(T.money)} NOT NULL,
      budget_max_cents ${t(T.money)} NOT NULL,
      experience_level ${s(20)} NOT NULL DEFAULT 'intermediate' CHECK (experience_level IN ('entry','intermediate','expert')),
      duration ${s(60)} NOT NULL DEFAULT '',
      status ${s(20)} NOT NULL DEFAULT 'open' CHECK (status IN ('open','in_progress','closed','removed')),
      ${created},
      ${fk('client_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS saved_jobs (
      user_id ${t(T.int)} NOT NULL,
      job_id ${t(T.int)} NOT NULL,
      PRIMARY KEY (user_id, job_id),
      ${fk('user_id', 'users', ' ON DELETE CASCADE')},
      ${fk('job_id', 'jobs', ' ON DELETE CASCADE')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS proposals (
      id ${t(T.id)},
      job_id ${t(T.int)} NOT NULL,
      freelancer_id ${t(T.int)} NOT NULL,
      cover_letter ${s(5000)} NOT NULL,
      bid_cents ${t(T.money)} NOT NULL,
      duration ${s(60)} NOT NULL DEFAULT '',
      status ${s(20)} NOT NULL DEFAULT 'submitted' CHECK (status IN ('submitted','shortlisted','declined','withdrawn','hired')),
      ${created},
      UNIQUE (job_id, freelancer_id),
      ${fk('job_id', 'jobs')},
      ${fk('freelancer_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS contracts (
      id ${t(T.id)},
      job_id ${t(T.int)} NOT NULL,
      proposal_id ${t(T.int)},
      client_id ${t(T.int)} NOT NULL,
      freelancer_id ${t(T.int)} NOT NULL,
      title ${s(150)} NOT NULL,
      type ${s(10)} NOT NULL CHECK (type IN ('fixed','hourly')),
      rate_cents ${t(T.money)} NOT NULL DEFAULT 0,
      status ${s(20)} NOT NULL DEFAULT 'active' CHECK (status IN ('active','completed','cancelled')),
      ${created},
      ended_at ${t(T.time)},
      ${fk('job_id', 'jobs')},
      ${fk('proposal_id', 'proposals')},
      ${fk('client_id', 'users')},
      ${fk('freelancer_id', 'users')}
    )${tail}`,
    // pending -> funded (client money in escrow) -> submitted -> released (paid, minus fee); or refunded / disputed / cancelled
    `CREATE TABLE IF NOT EXISTS milestones (
      id ${t(T.id)},
      contract_id ${t(T.int)} NOT NULL,
      title ${s(200)} NOT NULL,
      amount_cents ${t(T.money)} NOT NULL CHECK (amount_cents > 0),
      due_date ${s(10)} NOT NULL DEFAULT '',
      status ${s(20)} NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','funded','submitted','released','refunded','disputed','cancelled')),
      submission_note ${s(5000)} NOT NULL DEFAULT '',
      created_by ${t(T.int)} NOT NULL,
      ${created},
      updated_at ${t(T.time)} NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ${fk('contract_id', 'contracts')},
      ${fk('created_by', 'users')}
    )${tail}`,
    // Ledger. user_id NULL = the platform's own account (fees). Positive = money in.
    `CREATE TABLE IF NOT EXISTS transactions (
      id ${t(T.id)},
      user_id ${t(T.int)},
      type ${s(30)} NOT NULL,
      amount_cents ${t(T.money)} NOT NULL,
      description ${s(300)} NOT NULL DEFAULT '',
      ref_type ${s(20)} NOT NULL DEFAULT '',
      ref_id ${t(T.int)},
      ${created},
      ${fk('user_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS payments (
      id ${t(T.id)},
      user_id ${t(T.int)} NOT NULL,
      provider ${s(40)} NOT NULL,
      amount_cents ${t(T.money)} NOT NULL CHECK (amount_cents > 0),
      status ${s(20)} NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','completed','failed')),
      external_id ${s(200)} NOT NULL DEFAULT '',
      sender ${s(100)} NOT NULL DEFAULT '',
      admin_note ${s(500)} NOT NULL DEFAULT '',
      ${created},
      completed_at ${t(T.time)},
      ${fk('user_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS withdrawals (
      id ${t(T.id)},
      user_id ${t(T.int)} NOT NULL,
      amount_cents ${t(T.money)} NOT NULL CHECK (amount_cents > 0),
      method ${s(40)} NOT NULL,
      account_details ${s(500)} NOT NULL,
      status ${s(20)} NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','rejected')),
      admin_note ${s(500)} NOT NULL DEFAULT '',
      ${created},
      processed_at ${t(T.time)},
      ${fk('user_id', 'users')}
    )${tail}`,
    // job_key = job_id or 0, so "no job" conversations are unique too (NULLs never clash in a UNIQUE index).
    `CREATE TABLE IF NOT EXISTS conversations (
      id ${t(T.id)},
      client_id ${t(T.int)} NOT NULL,
      freelancer_id ${t(T.int)} NOT NULL,
      job_id ${t(T.int)},
      job_key ${t(T.int)} NOT NULL DEFAULT 0,
      last_message_at ${t(T.time)} NOT NULL DEFAULT CURRENT_TIMESTAMP,
      ${created},
      UNIQUE (client_id, freelancer_id, job_key),
      ${fk('client_id', 'users')},
      ${fk('freelancer_id', 'users')},
      ${fk('job_id', 'jobs')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS messages (
      id ${t(T.id)},
      conversation_id ${t(T.int)} NOT NULL,
      sender_id ${t(T.int)} NOT NULL,
      body ${s(5000)} NOT NULL,
      ${created},
      ${fk('conversation_id', 'conversations')},
      ${fk('sender_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS conversation_reads (
      conversation_id ${t(T.int)} NOT NULL,
      user_id ${t(T.int)} NOT NULL,
      last_read_id ${t(T.int)} NOT NULL DEFAULT 0,
      PRIMARY KEY (conversation_id, user_id),
      ${fk('conversation_id', 'conversations')},
      ${fk('user_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS reviews (
      id ${t(T.id)},
      contract_id ${t(T.int)} NOT NULL,
      reviewer_id ${t(T.int)} NOT NULL,
      reviewee_id ${t(T.int)} NOT NULL,
      rating ${t(T.int)} NOT NULL CHECK (rating BETWEEN 1 AND 5),
      comment ${s(2000)} NOT NULL DEFAULT '',
      ${created},
      UNIQUE (contract_id, reviewer_id),
      ${fk('contract_id', 'contracts')},
      ${fk('reviewer_id', 'users')},
      ${fk('reviewee_id', 'users')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS notifications (
      id ${t(T.id)},
      user_id ${t(T.int)} NOT NULL,
      message ${s(500)} NOT NULL,
      link ${s(200)} NOT NULL DEFAULT '',
      is_read ${t(T.int)} NOT NULL DEFAULT 0,
      ${created},
      ${fk('user_id', 'users', ' ON DELETE CASCADE')}
    )${tail}`,
    `CREATE TABLE IF NOT EXISTS disputes (
      id ${t(T.id)},
      contract_id ${t(T.int)} NOT NULL,
      milestone_id ${t(T.int)} NOT NULL,
      raised_by ${t(T.int)} NOT NULL,
      reason ${s(5000)} NOT NULL,
      status ${s(20)} NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved')),
      resolution ${s(20)} NOT NULL DEFAULT '',
      freelancer_share_cents ${t(T.money)} NOT NULL DEFAULT 0,
      admin_note ${s(2000)} NOT NULL DEFAULT '',
      ${created},
      resolved_at ${t(T.time)},
      ${fk('contract_id', 'contracts')},
      ${fk('milestone_id', 'milestones')},
      ${fk('raised_by', 'users')}
    )${tail}`,
    // Small key/value store, e.g. when the last automatic backup ran.
    `CREATE TABLE IF NOT EXISTS app_state (
      k ${s(50)} NOT NULL PRIMARY KEY,
      v ${s(2000)} NOT NULL
    )${tail}`,
  ];
}

const INDEXES = [
  ['jobs_status', 'jobs', 'status, created_at'],
  ['tx_user', 'transactions', 'user_id, id'],
  ['msg_conv', 'messages', 'conversation_id, id'],
  ['notif_user', 'notifications', 'user_id, id'],
  ['ms_contract', 'milestones', 'contract_id'],
  ['sess_exp', 'sessions', 'expires_at'],
];

// ---------------------------------------------------------------- SQLite driver
function sqliteDriver(file) {
  // Imported lazily so production (MySQL) never loads the experimental module.
  // eslint-disable-next-line global-require
  const { DatabaseSync } = process.getBuiltinModule('node:sqlite');
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  for (const sql of schema('sqlite')) db.exec(sql);
  for (const [name, table, cols] of INDEXES) db.exec(`CREATE INDEX IF NOT EXISTS ${name} ON ${table}(${cols})`);

  const cache = new Map();
  const stmt = (sql) => {
    let s = cache.get(sql);
    if (!s) { s = db.prepare(sql); cache.set(sql, s); }
    return s;
  };
  const plain = (r) => (r ? { ...r } : undefined);

  // One connection: a transaction holds a lock so other requests' queries wait instead of joining it.
  let lock = Promise.resolve();
  const inTx = new AsyncLocalStorage();
  const wait = () => (inTx.getStore() ? null : lock);

  const q = {
    async get(sql, ...p) { await wait(); return plain(stmt(sql).get(...p)); },
    async all(sql, ...p) { await wait(); return stmt(sql).all(...p).map(plain); },
    async run(sql, ...p) {
      await wait();
      const r = stmt(sql).run(...p);
      return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
    },
  };
  return {
    dialect: 'sqlite',
    ...q,
    async tx(fn) {
      if (inTx.getStore()) return fn();
      let release;
      const prev = lock;
      lock = new Promise((r) => { release = r; });
      await prev;
      try {
        return await inTx.run(true, async () => {
          db.exec('BEGIN IMMEDIATE');
          try {
            const out = await fn();
            db.exec('COMMIT');
            return out;
          } catch (e) {
            db.exec('ROLLBACK');
            throw e;
          }
        });
      } finally {
        release();
      }
    },
    isDuplicate: (e) => /UNIQUE constraint failed|PRIMARY KEY/i.test(String(e?.message)),
    async close() { db.close(); },
  };
}

// ---------------------------------------------------------------- MySQL / MariaDB driver
async function mysqlDriver(cfg) {
  const mysql = (await import('mysql2/promise')).default;
  const pool = mysql.createPool({
    ...cfg,
    waitForConnections: true,
    connectionLimit: Number(process.env.DB_POOL_SIZE || 8),
    dateStrings: true, // DATETIME comes back as "YYYY-MM-DD HH:MM:SS", same as SQLite
    decimalNumbers: true, // SUM()/AVG() come back as numbers
    timezone: 'Z',
    charset: 'utf8mb4',
  });
  pool.on('connection', (c) => c.query("SET time_zone = '+00:00'"));
  const conn = new AsyncLocalStorage();
  const exec = async (sql, p) => {
    const [res] = await (conn.getStore() || pool).query(sql, p);
    return res;
  };
  const db = {
    dialect: 'mysql',
    async get(sql, ...p) { const r = await exec(sql, p); return r[0] ? { ...r[0] } : undefined; },
    async all(sql, ...p) { return (await exec(sql, p)).map((r) => ({ ...r })); },
    async run(sql, ...p) { const r = await exec(sql, p); return { changes: r.affectedRows, id: r.insertId }; },
    // Deadlocks can happen when requests touch the same rows at the same moment. MySQL then rolls one
    // transaction back; we simply run it again (everything it did was undone, so this is safe).
    async tx(fn) {
      if (conn.getStore()) return fn();
      for (let attempt = 1; ; attempt++) {
        const c = await pool.getConnection();
        try {
          await c.beginTransaction();
          const out = await conn.run(c, fn);
          await c.commit();
          return out;
        } catch (e) {
          await c.rollback().catch(() => {});
          const retry = (e?.code === 'ER_LOCK_DEADLOCK' || e?.code === 'ER_LOCK_WAIT_TIMEOUT') && attempt < 5;
          if (!retry) throw e;
          await new Promise((r) => setTimeout(r, 20 * attempt + Math.random() * 30));
        } finally {
          c.release();
        }
      }
    },
    isDuplicate: (e) => e?.code === 'ER_DUP_ENTRY',
    async close() { await pool.end(); },
  };
  for (const sql of schema('mysql')) await exec(sql);
  for (const [name, table, cols] of INDEXES) {
    const has = await db.get('SELECT 1 x FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?', table, name);
    if (!has) await exec(`CREATE INDEX ${name} ON ${table}(${cols})`);
  }
  return db;
}

// Picks the driver from the environment.
//   DATABASE_URL=mysql://user:pass@host:3306/dbname   or   DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME
//   otherwise DATABASE_FILE (SQLite path, default data/workbridge.db) — ':memory:' for tests
export async function openDb(env = process.env, defaultFile = 'data/workbridge.db') {
  if (env.DATABASE_URL && /^mysql/i.test(env.DATABASE_URL)) return mysqlDriver({ uri: env.DATABASE_URL });
  if (env.DB_HOST) {
    return mysqlDriver({
      host: env.DB_HOST, port: Number(env.DB_PORT || 3306), user: env.DB_USER, password: env.DB_PASSWORD, database: env.DB_NAME,
    });
  }
  return sqliteDriver(env.DATABASE_FILE || defaultFile);
}
