/**
 * Servidor de Redly.
 *
 *   - Sirve la landing page (public/).
 *   - POST /api/subscribe          guarda el email en la base de datos.
 *   - GET  /unsubscribe?token=...  da de baja (enlace que va en cada email).
 *   - GET  /api/sources            lista de periódicos (para la landing).
 *   - GET  /api/today              titulares y comparativa de la última edición (para la landing).
 *   - POST /api/visit              registra una visita a la portada (sin cookies).
 *   - GET  /admin/stats?key=       visitas, altas y conversión de los últimos 30 días.
 *   - GET  /admin/subscribers?key= descarga los suscriptores en CSV.
 *   - GET  /admin/welcome-pending?key= envía la bienvenida a quien aún no la ha recibido.
 *   - GET  /admin/run-daily?key=   despierta el servidor y lanza el envío del día si toca (lo llama
 *                                  cada 10 min alrededor de las 8:00 el workflow de GitHub Actions
 *                                  .github/workflows/envio-diario.yml: en el plan gratuito de Render el
 *                                  servidor se duerme y el programador interno no llegaría a las 8:00).
 *   - GET  /healthz                comprobación de estado para Render.
 *   - Programador interno: cada día a SEND_TIME (hora de Madrid) envía la newsletter (si está despierto).
 *
 * Los datos viven en MongoDB (src/db.js, MONGO_URI): el servicio no necesita disco.
 *
 * Arranque:  npm start
 */

try {
  process.loadEnvFile(); // carga .env si existe
} catch {}

const http = require("node:http");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const db = require("./src/db");
const FEEDS = require("./src/feeds");
const { runDailySend, sendWelcome, todayInMadrid, isAfterSendTime } = require("./src/newsletter");
const { notifyNewSubscriber } = require("./src/notify");

const PORT = Number(process.env.PORT) || 3000;
const SEND_TIME = process.env.SEND_TIME || "08:00";
const PUBLIC_DIR = path.join(__dirname, "public");

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

// --- Utilidades -------------------------------------------------------

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

function sendPage(res, status, title, message) {
  res.writeHead(status, { "Content-Type": "text/html; charset=utf-8" });
  res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${title} · Redly</title><link rel="icon" href="/favicon.ico"><link rel="preconnect" href="https://fonts.googleapis.com"><link href="https://fonts.googleapis.com/css2?family=Archivo:wght@400;600&family=Newsreader:opsz,wght@6..72,400;6..72,600&display=swap" rel="stylesheet"><link rel="stylesheet" href="/styles.css"></head>
<body><main class="simple-page"><a class="logo" href="/" aria-label="Redly"><picture><source srcset="/marca/logo/redly-logo-claro.svg" media="(prefers-color-scheme: dark)"><img src="/marca/logo/redly-logo.svg" alt="Redly" height="40"></picture></a>
<h1>${title}</h1>${message.trim().startsWith("<") ? message : `<p>${message}</p>`}<a class="btn" href="/">Volver a Redly</a></main></body></html>`);
}

function readBody(req, limit = 10_000) {
  return new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => {
      data += chunk;
      if (data.length > limit) {
        reject(new Error("Cuerpo demasiado grande"));
        req.destroy();
      }
    });
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });
}

// IP real del visitante. En Render llega a través de su proxy, que la pone en X-Forwarded-For.
function clientIp(req) {
  const forwarded = req.headers["x-forwarded-for"];
  return (forwarded ? String(forwarded).split(",")[0] : req.socket.remoteAddress || "").trim();
}

// Límite sencillo contra abusos: como mucho `max` peticiones por IP y hora
function limiter(max) {
  const hits = new Map();
  return (ip) => {
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
    recent.push(now);
    hits.set(ip, recent);
    return recent.length > max;
  };
}
const rateLimited = limiter(10); // altas
const visitLimited = limiter(60); // visitas registradas

// --- Estadísticas de visitas ------------------------------------------

// Rastreadores y previsualizaciones de enlaces: no cuentan como visitas
const BOT_RE = /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|curl|wget|python|axios|node-fetch/i;

/** Fuente de la visita en forma corta: "reddit", "google.com", "directo"… */
function cleanSource(raw) {
  const s = String(raw || "")
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/[^a-z0-9._-]/g, "")
    .slice(0, 60);
  return s || "directo";
}

/** Huella anónima del visitante: IP + navegador + valor aleatorio del día. No se puede revertir. */
async function visitorId(req, day) {
  const salt = await db.dailySalt(day);
  return crypto
    .createHash("sha256")
    .update(`${salt}|${clientIp(req)}|${req.headers["user-agent"] || ""}`)
    .digest("hex")
    .slice(0, 20);
}

function percent(part, total) {
  return total ? `${((part / total) * 100).toFixed(1).replace(".", ",")} %` : "—";
}

/** Página de estadísticas de los últimos 30 días. */
async function statsPage() {
  const DAYS = 30;
  const days = [...Array(DAYS)].map((_, i) =>
    new Date(Date.now() - i * 864e5).toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" })
  );
  const fromDay = days[DAYS - 1];
  const madridDay = (utc) => new Date(utc.replace(" ", "T") + "Z").toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });

  const visits = Object.fromEntries((await db.visitsByDay(fromDay)).map((r) => [r.day, r.visits]));
  const subs = (await db.subscriptionsSince(fromDay)).filter((s) => madridDay(s.created_at) >= fromDay);
  const subsByDay = {};
  const subsBySource = {};
  for (const s of subs) {
    const d = madridDay(s.created_at);
    subsByDay[d] = (subsByDay[d] || 0) + 1;
    const src = s.source || "desconocido";
    subsBySource[src] = (subsBySource[src] || 0) + 1;
  }
  const visitsBySource = Object.fromEntries((await db.visitsBySource(fromDay)).map((r) => [r.source, r.visits]));

  const totalVisits = Object.values(visits).reduce((a, b) => a + b, 0);
  const totalSubs = subs.length;
  // La conversión solo compara altas y visitas del mismo periodo: desde el
  // primer día con visitas contadas (las altas anteriores no tienen visitas)
  const trackingStart = Object.keys(visits).sort()[0];
  const trackedSubs = trackingStart ? subs.filter((s) => madridDay(s.created_at) >= trackingStart).length : 0;
  const fmtDay = (d) => new Date(d + "T12:00:00").toLocaleDateString("es-ES", { weekday: "short", day: "numeric", month: "short" });
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

  const dayRows = days
    .filter((d) => visits[d] || subsByDay[d])
    .map((d) => `<tr><td>${fmtDay(d)}</td><td>${visits[d] || 0}</td><td>${subsByDay[d] || 0}</td><td>${percent(subsByDay[d] || 0, visits[d] || 0)}</td></tr>`)
    .join("");

  const sources = [...new Set([...Object.keys(visitsBySource), ...Object.keys(subsBySource)])].sort(
    (a, b) => (visitsBySource[b] || 0) - (visitsBySource[a] || 0)
  );
  const sourceRows = sources
    .map((s) => `<tr><td>${esc(s)}</td><td>${visitsBySource[s] || 0}</td><td>${subsBySource[s] || 0}</td><td>${percent(subsBySource[s] || 0, visitsBySource[s] || 0)}</td></tr>`)
    .join("");

  const empty = `<tr><td colspan="4">Todavía no hay datos.</td></tr>`;
  const active = await db.countActive();
  const migration = await db.migrationInfo();
  const migrationNote = migration
    ? `<p class="stats-note">Copia desde el disco antiguo (SQLite) el ${migration.at.toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}: ` +
      `${migration.found.subscribers} suscriptores en el disco (${migration.found.active} activos), ${migration.copied.subscribers} copiados; ` +
      `${migration.copied.issues}/${migration.found.issues} ediciones, ${migration.copied.sends}/${migration.found.sends} envíos y ${migration.copied.visits}/${migration.found.visits} visitas.</p>`
    : "";
  return `
<div class="stats">
  <div class="stats-totals">
    <div><span>${totalVisits}</span>visitantes</div>
    <div><span>${totalSubs}</span>altas (30 días)</div>
    <div><span>${percent(trackedSubs, totalVisits)}</span>conversión${trackingStart ? ` desde el ${new Date(trackingStart + "T12:00:00").toLocaleDateString("es-ES", { day: "numeric", month: "short" })}` : ""}</div>
    <div><span>${active}</span>suscriptores activos</div>
  </div>
  <h2>Por día</h2>
  <table><thead><tr><th>Día</th><th>Visitantes</th><th>Altas</th><th>Conversión</th></tr></thead><tbody>${dayRows || empty}</tbody></table>
  <h2>Por origen</h2>
  <table><thead><tr><th>Origen</th><th>Visitantes</th><th>Altas</th><th>Conversión</th></tr></thead><tbody>${sourceRows || empty}</tbody></table>
  ${migrationNote}
  <p class="stats-note">Últimos 30 días. Visitantes únicos por día, sin cookies ni IPs guardadas. Las altas anteriores a las estadísticas aparecen como origen «desconocido». Para saber cuánto trae un enlace concreto, añádele <code>?ref=nombre</code> (por ejemplo, <code>redly.es/?ref=reddit</code>).</p>
</div>`;
}

function serveStatic(req, res, pathname) {
  const file = path.normalize(path.join(PUBLIC_DIR, pathname === "/" ? "index.html" : pathname));
  if (!file.startsWith(PUBLIC_DIR)) return sendPage(res, 404, "No encontrado", "Esta página no existe.");

  fs.readFile(file, (err, content) => {
    if (err) return sendPage(res, 404, "No encontrado", "Esta página no existe.");
    res.writeHead(200, { "Content-Type": MIME[path.extname(file)] || "application/octet-stream" });
    res.end(content);
  });
}

// Clave de administración. La que genera Render puede llevar "+", que en una URL
// sin codificar llega como espacio: se aceptan ambas formas.
function isAdmin(url) {
  const key = process.env.ADMIN_KEY;
  const given = url.searchParams.get("key") || "";
  return !!key && (given === key || given.replace(/ /g, "+") === key);
}

function csvCell(value) {
  return `"${String(value ?? "").replace(/"/g, '""')}"`;
}

// --- Rutas ------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);

  try {
    if (req.method === "POST" && url.pathname === "/api/subscribe") {
      if (rateLimited(clientIp(req))) {
        return sendJson(res, 429, { ok: false, error: "Demasiados intentos. Prueba más tarde." });
      }
      const body = JSON.parse((await readBody(req)) || "{}");
      if (body.website) return sendJson(res, 200, { ok: true }); // honeypot anti-bots
      if (!body.consent) {
        return sendJson(res, 400, { ok: false, error: "Tienes que aceptar la política de privacidad." });
      }
      const { email, token, ...result } = await db.addSubscriber(body.email, cleanSource(body.source)); // el token de baja nunca sale al navegador
      if (result.ok && !result.alreadySubscribed) {
        // Aviso al administrador y bienvenida en segundo plano: no hacen esperar al visitante
        notifyNewSubscriber(email, { resubscribed: !!result.resubscribed });
        sendWelcome([{ email, token }]).catch((err) => console.error(`No se pudo enviar la bienvenida a ${email}:`, err.message));
      }
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    // Visita a la portada (la avisa el navegador; los robots que no ejecutan la página no cuentan)
    if (req.method === "POST" && url.pathname === "/api/visit") {
      const ip = clientIp(req);
      if (!visitLimited(ip) && !BOT_RE.test(req.headers["user-agent"] || "")) {
        let source = "directo";
        try {
          source = cleanSource(JSON.parse((await readBody(req, 2000)) || "{}").source);
        } catch {}
        const day = todayInMadrid();
        await db.recordVisit(day, await visitorId(req, day), source);
      }
      res.writeHead(204);
      return res.end();
    }

    if (req.method === "GET" && url.pathname === "/admin/stats") {
      if (!isAdmin(url)) return sendPage(res, 403, "Acceso denegado", "Clave incorrecta.");
      return sendPage(res, 200, "Estadísticas", await statsPage());
    }

    if (req.method === "GET" && url.pathname === "/unsubscribe") {
      const done = await db.unsubscribe(url.searchParams.get("token"));
      return done
        ? sendPage(res, 200, "Te has dado de baja", "Ya no recibirás más correos de Redly. Si cambias de idea, puedes volver a suscribirte cuando quieras.")
        : sendPage(res, 400, "Enlace no válido", "Este enlace de baja no es válido o ya lo usaste.");
    }

    if (req.method === "GET" && url.pathname === "/healthz") {
      return sendJson(res, 200, { ok: true }); // Render lo usa para saber si el servidor está vivo
    }

    // Portada de la web: titulares y comparativa de la última edición publicada
    if (req.method === "GET" && url.pathname === "/api/today") {
      const issue = await db.latestIssue();
      if (!issue) return sendJson(res, 200, { ok: false });
      const { intro, sections = [], comparisons = [] } = issue.content;
      const stories = sections.flatMap((s) =>
        (s.stories || []).map((st) => ({ section: s.name, title: st.title, sources: st.sources || [], link: st.link }))
      );
      const comparison = comparisons[0]
        ? { topic: comparisons[0].topic, common: comparisons[0].common, headlines: comparisons[0].headlines.map(({ source, title }) => ({ source, title })) }
        : null;
      return sendJson(res, 200, { ok: true, day: issue.day, intro, stories: stories.slice(0, 6), comparison });
    }

    if (req.method === "GET" && url.pathname === "/api/sources") {
      return sendJson(res, 200, FEEDS.map(({ name, category }) => ({ name, category })));
    }

    if (req.method === "GET" && url.pathname === "/admin/subscribers") {
      if (!isAdmin(url)) return sendPage(res, 403, "Acceso denegado", "Clave incorrecta.");
      const rows = await db.allSubscribers();
      const csv = ["email,alta,baja", ...rows.map((r) => [r.email, r.created_at, r.unsubscribed_at].map(csvCell).join(","))].join("\n");
      res.writeHead(200, {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="redly-suscriptores-${todayInMadrid()}.csv"`,
      });
      return res.end(csv);
    }

    // Envía la bienvenida (con las noticias de hoy si ya pasaron las 8:00) a los
    // suscriptores que aún no la han recibido. Cada uno la recibe una sola vez.
    if (req.method === "GET" && url.pathname === "/admin/welcome-pending") {
      if (!isAdmin(url)) return sendPage(res, 403, "Acceso denegado", "Clave incorrecta.");
      const pending = await db.unwelcomedSubscribers();
      const sent = await sendWelcome(pending);
      return sendPage(res, 200, "Bienvenidas enviadas", `Se ha enviado el correo de bienvenida a ${sent} de ${pending.length} suscriptores pendientes.`);
    }

    // Lo llama el workflow de GitHub Actions alrededor de las 8:00: despierta el servidor (plan gratuito)
    // y lanza el envío si ya es la hora y no se ha enviado hoy. Responde enseguida; el envío sigue detrás.
    if (req.method === "GET" && url.pathname === "/admin/run-daily") {
      if (!isAdmin(url)) return sendJson(res, 403, { ok: false, error: "Clave incorrecta" });
      return sendJson(res, 200, { ok: true, status: await dailyStatus() });
    }

    if (req.method === "GET") return serveStatic(req, res, url.pathname);

    sendJson(res, 405, { ok: false, error: "Método no permitido" });
  } catch (err) {
    console.error(err);
    sendJson(res, 400, { ok: false, error: "Petición no válida" });
  }
});

// --- Programador diario -----------------------------------------------

let sending = false;
let retryAfter = 0; // tras un fallo, espera 30 min antes de reintentar
async function tick() {
  if (sending || Date.now() < retryAfter || !isAfterSendTime()) return;

  // Se marca antes de mirar la base de datos: el programador y /admin/run-daily no pueden enviar a la vez
  sending = true;
  try {
    if (await db.alreadySentOn(todayInMadrid())) return;
    await runDailySend();
  } catch (err) {
    console.error("Error enviando la newsletter:", err.message);
    retryAfter = Date.now() + 30 * 60 * 1000;
  } finally {
    sending = false;
  }
}

/** Estado del envío de hoy para /admin/run-daily; si toca, lo lanza (sin esperar a que termine). */
async function dailyStatus() {
  if (sending) return "enviando";
  if (!isAfterSendTime()) return `antes de las ${SEND_TIME}`;
  if (await db.alreadySentOn(todayInMadrid())) return "ya enviada hoy";
  if (Date.now() < retryAfter) return "falló hace poco; se reintentará";
  tick();
  return "empieza el envío";
}

db.connect()
  .then(async () => {
    const active = await db.countActive();
    server.listen(PORT, () => {
      console.log(`Redly escuchando en http://localhost:${PORT}`);
      console.log(`Suscriptores activos: ${active} · Envío diario a las ${SEND_TIME} (Madrid)`);
      setInterval(tick, 60 * 1000);
    });
  })
  .catch((err) => {
    console.error(`No se puede conectar con MongoDB: ${err.message}. Revisa MONGO_URI.`);
    process.exit(1);
  });
