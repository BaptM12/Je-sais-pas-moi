// Devizo — base de données SQLite (module intégré à Node 22, aucune dépendance).
const { DatabaseSync } = require("node:sqlite");
const path = require("node:path");
const fs = require("node:fs");

const file = process.env.DATABASE_PATH || path.join(__dirname, "..", "data", "devizo.db");
if (file !== ":memory:") fs.mkdirSync(path.dirname(file), { recursive: true });
const db = new DatabaseSync(file);

db.exec(`
  PRAGMA journal_mode = WAL;
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    email TEXT UNIQUE NOT NULL,
    pass_hash TEXT NOT NULL,
    profile TEXT NOT NULL DEFAULT '{}',          -- entreprise + prix personnalisés (JSON)
    plan TEXT,                                   -- solo | pro | team
    sub_status TEXT,                             -- statut Stripe : active, trialing, past_due, canceled…
    stripe_customer_id TEXT,
    trial_ends_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS quotes (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    number TEXT NOT NULL,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    PRIMARY KEY (user_id, number)
  );
`);

module.exports = db;
