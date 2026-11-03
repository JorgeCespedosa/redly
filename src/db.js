/**
 * Base de datos de Redly en MongoDB (MongoDB Atlas en producción): suscriptores,
 * envíos, ediciones del día y visitas.
 *
 * Antes era un SQLite en el disco persistente de Render (data/redly.db). Al
 * conectar por primera vez, si ese archivo existe, se copia todo a MongoDB una
 * sola vez (ver migrateFromSqlite) y el SQLite se deja intacto. Así el servicio
 * ya no necesita disco y puede ir en el plan gratuito de Render.
 *
 * Todas las funciones son asíncronas. Hay que llamar a connect() antes de usarlas.
 *
 *   MONGO_URI  cadena de conexión (por defecto, el MongoDB local)
 *   MONGO_DB   nombre de la base de datos (por defecto "redly"; se ignora el de la URI,
 *              así la misma cadena del clúster sirve para Madbee y para Redly)
 */

const { MongoClient } = require("mongodb");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

/** Valor de una variable sin espacios ni comillas que lo envuelvan (al copiarlo de un .env a un panel). */
function clean(value) {
  const text = String(value ?? "").trim();
  const quoted = /^(['"])(.*)\1$/s.exec(text);
  return (quoted ? quoted[2] : text).trim();
}

const MONGO_URI = clean(process.env.MONGO_URI) || "mongodb://127.0.0.1:27017";
const DB_NAME = clean(process.env.MONGO_DB) || "redly";
// Donde estaba el SQLite: en Render, el disco (DATA_DIR=/var/data); en local, ./data
const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, "..", "data");

let client = null;
/** Colecciones: subscribers, sends, issues, visits, salts y meta (marca de la migración). */
const col = {};

/** Conecta, crea los índices y, la primera vez, copia los datos del SQLite antiguo. */
async function connect() {
  if (client) return;
  client = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  const db = client.db(DB_NAME);
  for (const name of ["subscribers", "sends", "issues", "visits", "salts", "meta"]) col[name] = db.collection(name);
  await Promise.all([
    col.subscribers.createIndex({ email: 1 }, { unique: true }),
    col.subscribers.createIndex({ token: 1 }, { unique: true }),
    col.subscribers.createIndex({ createdAt: 1 }),
    col.visits.createIndex({ day: 1 }),
  ]);
  await migrateFromSqlite();
}

async function close() {
  if (!client) return;
  await client.close();
  client = null;
}

// --- Fechas -----------------------------------------------------------

/** Date → "AAAA-MM-DD HH:MM:SS" (UTC), el formato que usaba SQLite (estadísticas y CSV). */
function sqlTime(date) {
  return date ? date.toISOString().slice(0, 19).replace("T", " ") : null;
}

/** "AAAA-MM-DD HH:MM:SS" (UTC, de SQLite) → Date. */
function fromSqlTime(text) {
  return text ? new Date(String(text).replace(" ", "T") + "Z") : null;
}

// --- Suscriptores -----------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

/** Da de alta un email. Si ya existía dado de baja, lo reactiva. */
async function addSubscriber(rawEmail, source = null) {
  const email = normalizeEmail(rawEmail);
  if (!EMAIL_RE.test(email) || email.length > 254) {
    return { ok: false, error: "Email no válido" };
  }

  const existing = await col.subscribers.findOne({ email });
  if (existing && !existing.unsubscribedAt) {
    return { ok: true, alreadySubscribed: true, email, token: existing.token };
  }
  if (existing) {
    await col.subscribers.updateOne({ email }, { $set: { unsubscribedAt: null } });
    return { ok: true, resubscribed: true, email, token: existing.token };
  }

  const token = crypto.randomBytes(24).toString("hex");
  try {
    await col.subscribers.insertOne({ email, token, source, createdAt: new Date(), unsubscribedAt: null, welcomedAt: null });
  } catch (err) {
    // Dos altas del mismo email a la vez: la segunda ya lo encuentra suscrito
    if (err.code === 11000) return { ok: true, alreadySubscribed: true, email, token: (await col.subscribers.findOne({ email })).token };
    throw err;
  }
  return { ok: true, email, token };
}

/** Marca como dado de baja al suscriptor con ese token. */
async function unsubscribe(token) {
  const result = await col.subscribers.updateOne(
    { token: String(token || ""), unsubscribedAt: null },
    { $set: { unsubscribedAt: new Date() } }
  );
  return result.modifiedCount > 0;
}

const ACTIVE = { unsubscribedAt: null };
const BY_SIGNUP = { createdAt: 1, _id: 1 };

async function activeSubscribers() {
  return col.subscribers.find(ACTIVE, { projection: { _id: 0, email: 1, token: 1 } }).sort(BY_SIGNUP).toArray();
}

async function allSubscribers() {
  const rows = await col.subscribers.find({}).sort(BY_SIGNUP).toArray();
  return rows.map((r) => ({ email: r.email, created_at: sqlTime(r.createdAt), unsubscribed_at: sqlTime(r.unsubscribedAt) }));
}

async function countActive() {
  return col.subscribers.countDocuments(ACTIVE);
}

/** Altas (con fecha UTC "AAAA-MM-DD HH:MM:SS" y fuente) desde una fecha UTC ("AAAA-MM-DD"). */
async function subscriptionsSince(fromUtc) {
  const from = fromSqlTime(fromUtc.length === 10 ? `${fromUtc} 00:00:00` : fromUtc);
  const rows = await col.subscribers.find({ createdAt: { $gte: from } }).toArray();
  return rows.map((r) => ({ created_at: sqlTime(r.createdAt), source: r.source ?? null }));
}

/** Suscriptores activos que aún no han recibido el correo de bienvenida. */
async function unwelcomedSubscribers() {
  return col.subscribers
    .find({ ...ACTIVE, welcomedAt: null }, { projection: { _id: 0, email: 1, token: 1 } })
    .sort(BY_SIGNUP)
    .toArray();
}

async function markWelcomed(email) {
  await col.subscribers.updateOne({ email }, { $set: { welcomedAt: new Date() } });
}

// --- Envíos y ediciones -----------------------------------------------

async function alreadySentOn(day) {
  return !!(await col.sends.findOne({ _id: day }));
}

async function recordSend(day, recipients) {
  await col.sends.replaceOne({ _id: day }, { sentAt: new Date(), recipients }, { upsert: true });
}

// El contenido de cada edición se guarda como texto JSON (lo genera Claude: así
// ninguna clave rara puede chocar con las reglas de MongoDB)

/** Noticias guardadas de ese día (objeto) o null. */
async function getIssue(day) {
  const row = await col.issues.findOne({ _id: day });
  return row ? JSON.parse(row.content) : null;
}

/** Última edición guardada (hoy o la más reciente), o null. */
async function latestIssue() {
  const [row] = await col.issues.find({}).sort({ _id: -1 }).limit(1).toArray();
  return row ? { day: row._id, content: JSON.parse(row.content) } : null;
}

/** Noticias publicadas los `limit` días anteriores a `day` (para no repetirlas). */
async function recentIssues(day, limit = 3) {
  const rows = await col.issues.find({ _id: { $lt: day } }).sort({ _id: -1 }).limit(limit).toArray();
  return rows.map((r) => ({ day: r._id, content: JSON.parse(r.content) }));
}

async function saveIssue(day, content) {
  await col.issues.replaceOne({ _id: day }, { content: JSON.stringify(content), createdAt: new Date() }, { upsert: true });
}

// --- Estadísticas de visitas -----------------------------------------

/** Valor aleatorio del día (se crea al primer uso y se borran los de días anteriores). */
async function dailySalt(day) {
  const row = await col.salts.findOne({ _id: day });
  if (row) return row.salt;
  await col.salts.updateOne({ _id: day }, { $setOnInsert: { salt: crypto.randomBytes(16).toString("hex") } }, { upsert: true });
  await col.salts.deleteMany({ _id: { $lt: day } });
  return (await col.salts.findOne({ _id: day })).salt;
}

/** Registra una visita. La misma huella el mismo día solo cuenta una vez. */
async function recordVisit(day, visitor, source) {
  await col.visits.updateOne({ _id: `${day}|${visitor}` }, { $setOnInsert: { day, visitor, source } }, { upsert: true });
}

/** Visitantes únicos por día desde `fromDay`. */
async function visitsByDay(fromDay) {
  const rows = await col.visits
    .aggregate([{ $match: { day: { $gte: fromDay } } }, { $group: { _id: "$day", visits: { $sum: 1 } } }])
    .toArray();
  return rows.map((r) => ({ day: r._id, visits: r.visits }));
}

/** Visitantes únicos por fuente desde `fromDay`. */
async function visitsBySource(fromDay) {
  const rows = await col.visits
    .aggregate([{ $match: { day: { $gte: fromDay } } }, { $group: { _id: "$source", visits: { $sum: 1 } } }])
    .toArray();
  return rows.map((r) => ({ source: r._id, visits: r.visits }));
}

// --- Copia única desde el SQLite antiguo ------------------------------

/**
 * Si existe el SQLite de antes (DATA_DIR/redly.db) y aún no se ha copiado, copia
 * suscriptores, envíos, ediciones y visitas a MongoDB. Solo añade lo que falte
 * (nunca pisa un dato que ya esté en MongoDB) y deja el SQLite sin tocar. Queda
 * apuntado en meta (_id "sqlite-migration") con cuántas filas se copiaron.
 */
async function migrateFromSqlite() {
  const file = path.join(DATA_DIR, "redly.db");
  if (!fs.existsSync(file) || (await col.meta.findOne({ _id: "sqlite-migration" }))) return;

  const { DatabaseSync } = require("node:sqlite");
  const lite = new DatabaseSync(file, { readOnly: true });
  const tables = new Set(lite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name));
  const rows = (table) => (tables.has(table) ? lite.prepare(`SELECT * FROM ${table}`).all() : []);
  const upsertAll = async (collection, docs) => {
    if (!docs.length) return 0;
    const ops = docs.map(({ _id, ...doc }) => ({ updateOne: { filter: { _id }, update: { $setOnInsert: doc }, upsert: true } }));
    return (await collection.bulkWrite(ops, { ordered: false })).upsertedCount;
  };

  const subscribers = rows("subscribers");
  let copiedSubscribers = 0;
  for (const s of subscribers) {
    const result = await col.subscribers.updateOne(
      { email: s.email },
      {
        $setOnInsert: {
          email: s.email,
          token: s.token,
          source: s.source ?? null,
          createdAt: fromSqlTime(s.created_at) ?? new Date(),
          unsubscribedAt: fromSqlTime(s.unsubscribed_at),
          welcomedAt: fromSqlTime(s.welcomed_at),
        },
      },
      { upsert: true }
    );
    copiedSubscribers += result.upsertedCount;
  }
  const copied = {
    subscribers: copiedSubscribers,
    sends: await upsertAll(col.sends, rows("sends").map((r) => ({ _id: r.day, sentAt: fromSqlTime(r.sent_at), recipients: r.recipients }))),
    issues: await upsertAll(col.issues, rows("issues").map((r) => ({ _id: r.day, content: r.content, createdAt: fromSqlTime(r.created_at) }))),
    visits: await upsertAll(
      col.visits,
      rows("visits").map((r) => ({ _id: `${r.day}|${r.visitor}`, day: r.day, visitor: r.visitor, source: r.source }))
    ),
  };
  const found = {
    subscribers: subscribers.length,
    active: subscribers.filter((s) => !s.unsubscribed_at).length,
    sends: rows("sends").length,
    issues: rows("issues").length,
    visits: rows("visits").length,
  };
  lite.close();

  await col.meta.insertOne({ _id: "sqlite-migration", at: new Date(), file, found, copied });
  console.log(
    `Copiados del SQLite a MongoDB: ${copied.subscribers}/${found.subscribers} suscriptores, ${copied.sends}/${found.sends} envíos, ` +
      `${copied.issues}/${found.issues} ediciones y ${copied.visits}/${found.visits} visitas. El SQLite se deja intacto.`
  );
}

/** Resultado de la copia desde el SQLite ({ at, found, copied }) o null si no la hubo. */
async function migrationInfo() {
  return col.meta.findOne({ _id: "sqlite-migration" });
}

module.exports = {
  connect,
  close,
  dailySalt,
  recordVisit,
  visitsByDay,
  visitsBySource,
  subscriptionsSince,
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
  migrationInfo,
};
