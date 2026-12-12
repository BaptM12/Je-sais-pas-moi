// Adjudic — base de données SQLite (Node 22 intégré, zéro dépendance).
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");

const file = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "adjudic.db");
if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    profile TEXT NOT NULL DEFAULT '{}',
    plan TEXT,                                   -- veille | croissance | cabinet
    sub_status TEXT,                             -- active | trialing | past_due | canceled
    stripe_customer_id TEXT,
    trial_ends_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS pipeline (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    idweb TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'repere',       -- repere | redaction | depose | gagne | perdu
    notes TEXT NOT NULL DEFAULT '',
    tender_snapshot TEXT NOT NULL,
    dossier_md TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, idweb)
  );
  CREATE TABLE IF NOT EXISTS radars (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    query TEXT NOT NULL DEFAULT '',
    dept TEXT NOT NULL DEFAULT '',
    market_type TEXT NOT NULL DEFAULT '',
    only_mapa INTEGER NOT NULL DEFAULT 1,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS boamp_cache (
    cache_key TEXT PRIMARY KEY,
    payload TEXT NOT NULL,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS waitlist (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    sector TEXT NOT NULL DEFAULT '',
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS ai_usage (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    day TEXT NOT NULL,
    count INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, day)
  );
`);

module.exports = db;
