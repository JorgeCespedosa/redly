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

  -- Noticias elegidas cada día (JSON), para reutilizarlas en los correos de
  -- bienvenida sin volver a pagar a Claude
  CREATE TABLE IF NOT EXISTS issues (
    day        TEXT PRIMARY KEY,            -- YYYY-MM-DD (hora de Madrid)
    content    TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Migración: fecha en que se envió el correo de bienvenida (NULL = pendiente)
if (!db.prepare("PRAGMA table_info(subscribers)").all().some((c) => c.name === "welcomed_at")) {
  db.exec("ALTER TABLE subscribers ADD COLUMN welcomed_at TEXT");
}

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

  const existing = db.prepare("SELECT token, unsubscribed_at FROM subscribers WHERE email = ?").get(email);
  if (existing && !existing.unsubscribed_at) {
    return { ok: true, alreadySubscribed: true, email, token: existing.token };
  }
  if (existing) {
    db.prepare("UPDATE subscribers SET unsubscribed_at = NULL WHERE email = ?").run(email);
    return { ok: true, resubscribed: true, email, token: existing.token };
  }

  const token = crypto.randomBytes(24).toString("hex");
  db.prepare("INSERT INTO subscribers (email, token) VALUES (?, ?)").run(email, token);
  return { ok: true, email, token };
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

/** Noticias guardadas de ese día (objeto) o null. */
function getIssue(day) {
  const row = db.prepare("SELECT content FROM issues WHERE day = ?").get(day);
  return row ? JSON.parse(row.content) : null;
}

/** Última edición guardada (hoy o la más reciente), o null. */
function latestIssue() {
  const row = db.prepare("SELECT day, content FROM issues ORDER BY day DESC LIMIT 1").get();
  return row ? { day: row.day, content: JSON.parse(row.content) } : null;
}

/** Noticias publicadas los `limit` días anteriores a `day` (para no repetirlas). */
function recentIssues(day, limit = 3) {
  return db
    .prepare("SELECT day, content FROM issues WHERE day < ? ORDER BY day DESC LIMIT ?")
    .all(day, limit)
    .map((r) => ({ day: r.day, content: JSON.parse(r.content) }));
}

function saveIssue(day, content) {
  db.prepare("INSERT OR REPLACE INTO issues (day, content) VALUES (?, ?)").run(day, JSON.stringify(content));
}

/** Suscriptores activos que aún no han recibido el correo de bienvenida. */
function unwelcomedSubscribers() {
  return db
    .prepare("SELECT email, token FROM subscribers WHERE unsubscribed_at IS NULL AND welcomed_at IS NULL ORDER BY id")
    .all();
}

function markWelcomed(email) {
  db.prepare("UPDATE subscribers SET welcomed_at = datetime('now') WHERE email = ?").run(email);
}

module.exports = {
  addSubscriber,
  unsubscribe,
  activeSubscribers,
  allSubscribers,
  countActive,
  alreadySentOn,
  recordSend,
  getIssue,
  latestIssue,
  recentIssues,
  saveIssue,
  unwelcomedSubscribers,
  markWelcomed,
};
