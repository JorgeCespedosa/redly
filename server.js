/**
 * Servidor de Redly.
 *
 *   - Sirve la landing page (public/).
 *   - POST /api/subscribe          guarda el email en la base de datos.
 *   - GET  /unsubscribe?token=...  da de baja (enlace que va en cada email).
 *   - GET  /api/sources            lista de periódicos (para la landing).
 *   - GET  /api/today              titulares y comparativa de la última edición (para la landing).
 *   - GET  /admin/subscribers?key= descarga los suscriptores en CSV.
 *   - GET  /admin/welcome-pending?key= envía la bienvenida a quien aún no la ha recibido.
 *   - GET  /healthz                comprobación de estado para Render.
 *   - Programador interno: cada día a SEND_TIME (hora de Madrid) envía la newsletter.
 *
 * Arranque:  npm start
 */

try {
  process.loadEnvFile(); // carga .env si existe
} catch {}

const http = require("node:http");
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
<h1>${title}</h1><p>${message}</p><a class="btn" href="/">Volver a Redly</a></main></body></html>`);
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

// Límite sencillo contra spam: 10 altas por IP y hora
const hits = new Map();
function rateLimited(ip) {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > 10;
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
      const { email, token, ...result } = db.addSubscriber(body.email); // el token de baja nunca sale al navegador
      if (result.ok && !result.alreadySubscribed) {
        // Aviso al administrador y bienvenida en segundo plano: no hacen esperar al visitante
        notifyNewSubscriber(email, { resubscribed: !!result.resubscribed });
        sendWelcome([{ email, token }]).catch((err) => console.error(`No se pudo enviar la bienvenida a ${email}:`, err.message));
      }
      return sendJson(res, result.ok ? 200 : 400, result);
    }

    if (req.method === "GET" && url.pathname === "/unsubscribe") {
      const done = db.unsubscribe(url.searchParams.get("token"));
      return done
        ? sendPage(res, 200, "Te has dado de baja", "Ya no recibirás más correos de Redly. Si cambias de idea, puedes volver a suscribirte cuando quieras.")
        : sendPage(res, 400, "Enlace no válido", "Este enlace de baja no es válido o ya lo usaste.");
    }

    if (req.method === "GET" && url.pathname === "/healthz") {
      return sendJson(res, 200, { ok: true }); // Render lo usa para saber si el servidor está vivo
    }

    // Portada de la web: titulares y comparativa de la última edición publicada
    if (req.method === "GET" && url.pathname === "/api/today") {
      const issue = db.latestIssue();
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
      const rows = db.allSubscribers();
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
      const pending = db.unwelcomedSubscribers();
      const sent = await sendWelcome(pending);
      return sendPage(res, 200, "Bienvenidas enviadas", `Se ha enviado el correo de bienvenida a ${sent} de ${pending.length} suscriptores pendientes.`);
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
  if (sending || Date.now() < retryAfter || !isAfterSendTime() || db.alreadySentOn(todayInMadrid())) return;

  sending = true;
  try {
    await runDailySend();
  } catch (err) {
    console.error("Error enviando la newsletter:", err.message);
    retryAfter = Date.now() + 30 * 60 * 1000;
  } finally {
    sending = false;
  }
}

server.listen(PORT, () => {
  console.log(`Redly escuchando en http://localhost:${PORT}`);
  console.log(`Suscriptores activos: ${db.countActive()} · Envío diario a las ${SEND_TIME} (Madrid)`);
  setInterval(tick, 60 * 1000);
});
