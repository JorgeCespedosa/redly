/**
 * Base de datos de suscriptores (SQLite, archivo data/redly.db).
 *
 * Usa el módulo SQLite que trae Node (node:sqlite), así que no hace falta
 * instalar ni levantar ningún servidor de base de datos.
 */

const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// En Render apunta DATA_DIR al disco persistente (p. ej. /var/data); en local usa ./data
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");
fs.mkdirSync(DATA_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, "redly.db"));

db.exec(`
  CREATE TABLE IF NOT EXISTS subscribers (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    email           TEXT NOT NULL UNIQUE,
    token           TEXT NOT NULL UNIQUE,   -- para el enlace de baja
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    unsubscribed_at TEXT                    -- NULL = suscrito
  );

  -- Registro de envíos, para no mandar dos veces el mismo día
  CREATE TABLE IF NOT EXISTS sends (
    day        TEXT PRIMARY KEY,            -- YYYY-MM-DD (hora de Madrid)
    sent_at    TEXT NOT NULL DEFAULT (datetime('now')),
    recipients INTEGER NOT NULL
  );
`);

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/** Da de alta un email. Si ya existía dado de baja, lo reactiva. */
function addSubscriber(rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { ok: false, error: "Email no válido" };
  }

  const existing = db.prepare("SELECT unsubscribed_at FROM subscribers WHERE email = ?").get(email);
  if (existing && !existing.unsubscribed_at) {
    return { ok: true, alreadySubscribed: true };
  }
  if (existing) {
    db.prepare("UPDATE subscribers SET unsubscribed_at = NULL WHERE email = ?").run(email);
    return { ok: true, resubscribed: true };
  }

  const token = crypto.randomBytes(24).toString("hex");
  db.prepare("INSERT INTO subscribers (email, token) VALUES (?, ?)").run(email, token);
  return { ok: true };
}

/** Marca como dado de baja al suscriptor con ese token. */
function unsubscribe(token) {
  const result = db
    .prepare("UPDATE subscribers SET unsubscribed_at = datetime('now') WHERE token = ? AND unsubscribed_at IS NULL")
    .run(String(token || ""));
  return result.changes > 0;
}

function activeSubscribers() {
  return db.prepare("SELECT email, token FROM subscribers WHERE unsubscribed_at IS NULL ORDER BY id").all();
}

function allSubscribers() {
  return db.prepare("SELECT email, created_at, unsubscribed_at FROM subscribers ORDER BY id").all();
}

function countActive() {
  return db.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE unsubscribed_at IS NULL").get().n;
}

function alreadySentOn(day) {
  return !!db.prepare("SELECT 1 FROM sends WHERE day = ?").get(day);
}

function recordSend(day, recipients) {
  db.prepare("INSERT OR REPLACE INTO sends (day, recipients) VALUES (?, ?)").run(day, recipients);
}

module.exports = {
  addSubscriber,
  unsubscribe,
  activeSubscribers,
  allSubscribers,
  countActive,
  alreadySentOn,
  recordSend,
};
