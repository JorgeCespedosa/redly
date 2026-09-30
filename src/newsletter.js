/**
 * Genera y envía la newsletter diaria de Redly.
 *
 *   1. Descarga titulares de todas las fuentes RSS (src/feeds.js).
 *   2. Claude elige y resume las noticias más relevantes de cada sección
 *      (España, Internacional, Economía, Tecnología, Deportes) y las
 *      devuelve estructuradas.
 *   3. Se pintan con la plantilla de email de Redly y se envían (Resend)
 *      a todos los suscriptores activos, cada uno con su enlace de baja.
 */

const Parser = require("rss-parser");
const Anthropic = require("@anthropic-ai/sdk").default;
const { zodOutputFormat } = require("@anthropic-ai/sdk/helpers/zod");
const { z } = require("zod");
const FEEDS = require("./feeds");
const db = require("./db");

const MAX_ITEMS_PER_FEED = 5; // titulares por fuente antes de resumir (menos = más barato)
const MAX_SUMMARY_CHARS = 160; // resumen de cada titular que se le pasa a Claude
// Sonnet 5.5: la mitad de precio que Opus y de sobra para elegir y resumir noticias
const ANTHROPIC_MODEL = "claude-sonnet-5-5";
const PRICE_PER_MTOK = { input: 2, output: 10 }; // $ por millón de tokens (para el log de coste)
const RESEND_BATCH_SIZE = 100; // máximo que admite /emails/batch de Resend

// Secciones de la newsletter, en orden, y cuántas noticias lleva cada una
const SECTIONS = [
  { name: "España", emoji: "📰", count: "4" },
  { name: "Internacional", emoji: "🌍", count: "4" },
  { name: "Economía", emoji: "📈", count: "3" },
  { name: "Tecnología", emoji: "💡", count: "3" },
  { name: "Deportes", emoji: "⚽", count: "3" },
];

/** Fecha de hoy en Madrid como YYYY-MM-DD. */
function todayInMadrid() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
}

// --- 1. Descargar titulares -------------------------------------------

async function fetchHeadlines() {
  const parser = new Parser({ timeout: 10000, headers: { "User-Agent": "Mozilla/5.0 (Redly newsletter)" } });

  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const parsed = await parser.parseURL(feed.url);
      return (parsed.items || []).slice(0, MAX_ITEMS_PER_FEED).map((item) => ({
        fuente: feed.name,
        categoria: feed.category,
        titulo: (item.title || "").trim(),
        resumen: (item.contentSnippet || item.summary || "").trim().slice(0, MAX_SUMMARY_CHARS),
        link: item.link || "",
      }));
    })
  );

  const headlines = [];
  results.forEach((r, i) => {
    if (r.status === "fulfilled") headlines.push(...r.value);
    else console.error(`No se pudo leer el feed "${FEEDS[i].name}": ${r.reason.message}`);
  });
  return headlines;
}

// --- 2. Claude elige y resume las noticias ----------------------------

// Esquema de la respuesta: Claude devuelve las noticias estructuradas y
// nosotros las pintamos con la plantilla (así el diseño siempre es el mismo)
const NewsletterSchema = z.object({
  intro: z.string().describe("Una frase de bienvenida que resuma el tono del día (máx. 25 palabras)."),
  sections: z.array(
    z.object({
      name: z.enum(SECTIONS.map((s) => s.name)),
      stories: z.array(
        z.object({
          title: z.string().describe("Titular claro y directo, reescrito por ti."),
          summary: z.string().describe("Máximo 2-3 frases cortas (unas 50 palabras): qué ha pasado y por qué importa."),
          sources: z.array(z.string()).describe("Medios que la cuentan."),
          link: z.string().describe("Enlace original de una de las fuentes."),
        })
      ),
    })
  ),
});

async function selectStories(headlines) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta la variable de entorno ANTHROPIC_API_KEY");
  const client = new Anthropic();

  const plan = SECTIONS.map((s) => `- ${s.name}: ${s.count} noticias`).join("\n");
  const systemPrompt = `Eres el editor jefe de Redly, una newsletter diaria de noticias en español. Recibes los titulares de hoy de muchos periódicos (cada uno con su categoría) y eliges lo más relevante del día.

Cubre todas estas secciones, con este número de noticias:
${plan}

- Elige por relevancia e impacto: lo que un lector informado debería saber hoy.
- Si varios medios cuentan lo mismo, es una sola noticia con todas sus fuentes.
- Cada noticia va en una única sección. Descarta contenido patrocinado, ofertas y horóscopos.
- Puedes usar titulares de cualquier fuente para cualquier sección si encaja mejor (p. ej. una noticia internacional de El País).
- Escribe en español (traduce si la fuente está en inglés), con tono claro y neutral.
- Resúmenes breves: como mucho 2-3 frases cortas (unas 50 palabras). El lector tiene el enlace para ampliar.`;

  const response = await client.beta.messages.parse({
    model: ANTHROPIC_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // si el modelo rechaza la petición, la reintenta con otro automáticamente
    output_config: { effort: "low", format: zodOutputFormat(NewsletterSchema) },
    system: systemPrompt,
    messages: [{ role: "user", content: `Titulares de hoy:\n\n${JSON.stringify(headlines)}` }],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude rechazó generar la newsletter.");
  const { input_tokens, output_tokens } = response.usage;
  const cost = (input_tokens * PRICE_PER_MTOK.input + output_tokens * PRICE_PER_MTOK.output) / 1e6;
  console.log(`Tokens: ${input_tokens} entrada / ${output_tokens} salida → coste aprox. ${cost.toFixed(3)} $`);

  if (response.stop_reason === "max_tokens") throw new Error("La respuesta de Claude se cortó (max_tokens).");
  if (!response.parsed_output) throw new Error("Claude no devolvió las noticias en el formato esperado");
  return response.parsed_output;
}

// --- 3. Plantilla del email -------------------------------------------

const RED = "#CC0A1E"; // rojo de marca
const CREAM = "#F7F3EC"; // fondo crema de marca
const INK = "#141414";

function publicUrl() {
  return (process.env.PUBLIC_URL || "http://localhost:3000").replace(/\/$/, "");
}

function esc(text) {
  return String(text ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeUrl(url) {
  return /^https?:\/\//i.test(url || "") ? esc(url) : "#";
}

/** Logotipo en PNG (los clientes de correo no se llevan bien con SVG). Si se bloquean
 *  las imágenes, el texto alternativo se ve como "Redly" en serif negrita. */
function logoImg(file, width, fontSize) {
  return `<img src="${publicUrl()}/email/${file}" width="${width}" alt="Redly"
    style="display:block;margin:0 auto;border:0;width:${width}px;max-width:100%;height:auto;font:bold ${fontSize}px Georgia,serif;color:${INK}">`;
}

/** Franja crema con el logotipo (primera fila de todos los correos). */
function renderHeader() {
  return `
      <tr><td align="center" style="padding:32px 24px;background:${CREAM}">${logoImg("redly-logo-800.png", 200, 36)}</td></tr>`;
}

/** Cabecera y noticias del email (filas de la tabla principal, sin el pie). */
function renderNewsletter(content) {
  return renderHeader() + renderIssue(content);
}

/** Bloque de noticias: fecha, "Lo que hay que saber hoy", intro y secciones. */
function renderIssue({ intro, sections }) {
  const today = new Date().toLocaleDateString("es-ES", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "Europe/Madrid",
  });

  const byName = Object.fromEntries((sections || []).map((s) => [s.name, s.stories || []]));

  const sectionsHtml = SECTIONS.filter((s) => byName[s.name]?.length)
    .map((s) => {
      const stories = byName[s.name]
        .map(
          (story) => `
        <tr><td style="padding:0 0 22px">
          <a href="${safeUrl(story.link)}" style="font:bold 18px/1.35 Georgia,'Times New Roman',serif;color:${INK};text-decoration:none">${esc(story.title)}</a>
          <p style="margin:6px 0 8px;font:15px/1.6 Arial,Helvetica,sans-serif;color:#3d3833">${esc(story.summary)}</p>
          <p style="margin:0;font:12px/1.4 Arial,Helvetica,sans-serif;color:#8a8279">
            ${esc((story.sources || []).join(" · "))}
            &nbsp;&nbsp;<a href="${safeUrl(story.link)}" style="color:${RED};font-weight:bold;text-decoration:none">Leer más →</a>
          </p>
        </td></tr>`
        )
        .join("");

      return `
      <tr><td style="padding:28px 0 14px">
        <span style="font:bold 12px/1 Arial,Helvetica,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${RED}">${s.emoji}&nbsp; ${esc(s.name)}</span>
        <div style="height:3px;background:${RED};width:40px;margin-top:10px;line-height:3px;font-size:0">&nbsp;</div>
      </td></tr>
      ${stories}`;
    })
    .join("");

  return `
      <tr><td style="padding:36px 32px 8px;background:#ffffff">
        <p style="margin:0 0 6px;font:13px Arial,Helvetica,sans-serif;color:#8a8279">${esc(today.charAt(0).toUpperCase() + today.slice(1))}</p>
        <h1 style="margin:0 0 10px;font:bold 28px/1.2 Georgia,serif;color:${INK}">Lo que hay que saber hoy</h1>
        <p style="margin:0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#6b645c">${esc(intro)}</p>
      </td></tr>
      <tr><td style="padding:0 32px 16px;background:#ffffff">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sectionsHtml}</table>
      </td></tr>`;
}

/** Mensaje de bienvenida. Si ya hay noticias de hoy, las presenta debajo. */
function renderWelcome({ withIssue }) {
  const next = withIssue
    ? "Como te has suscrito después del envío de las 8:00, aquí tienes las noticias de hoy para que no te pierdas nada. A partir de mañana te llegarán cada día a las 8:00."
    : "Hoy a las 8:00 recibirás tu primer Redly, y a partir de ahí, cada mañana a la misma hora.";
  return `
      <tr><td style="padding:36px 32px ${withIssue ? "28px" : "36px"};background:#ffffff;${withIssue ? "border-bottom:1px solid #eee7dc;" : ""}">
        <h1 style="margin:0 0 12px;font:bold 26px/1.2 Georgia,serif;color:${INK}">¡Gracias por suscribirte!</h1>
        <p style="margin:0 0 10px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3d3833">Cada mañana leemos 25 periódicos por ti y te enviamos lo que hay que saber del día, sin ruido y en cinco minutos de lectura.</p>
        <p style="margin:0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3d3833">${next}</p>
      </td></tr>`;
}

/** Email completo: marco, cabecera + noticias y pie crema con el enlace de baja bien separado. */
function withFooter(rows, unsubscribeUrl) {
  return `
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ebe6de">
  <tr><td align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
      ${rows}
      <tr><td align="center" style="padding:32px 24px 28px;background:${CREAM};border-top:1px solid #e6dfd3;font:13px/1.7 Arial,Helvetica,sans-serif;color:#8a8279">
        ${logoImg("redly-logo-400.png", 110, 20)}
        <p style="margin:14px 0 0">Noticias sin ruido, cada mañana a las 8.<br>Recibes este correo porque te suscribiste a Redly.</p>
        <table role="presentation" cellpadding="0" cellspacing="0" style="margin:20px auto 0"><tr>
          <td style="border:1px solid #cfc7bd;border-radius:8px;background:#ffffff">
            <a href="${unsubscribeUrl}" style="display:inline-block;padding:10px 22px;font:bold 13px Arial,Helvetica,sans-serif;color:#6b645c;text-decoration:none">Darme de baja</a>
          </td>
        </tr></table>
      </td></tr>
    </table>
  </td></tr>
  </table>`;
}

// --- 4. Enviar ----------------------------------------------------------

/**
 * Envía un correo personalizado a cada destinatario (en lotes de 100).
 * `rows` son las filas del cuerpo; a cada uno se le añade su pie con enlace de baja.
 * Devuelve los destinatarios que Resend aceptó.
 */
async function sendEmails(rows, subscribers, subject) {
  const { RESEND_API_KEY, NEWSLETTER_FROM } = process.env;
  if (!RESEND_API_KEY) throw new Error("Falta la variable de entorno RESEND_API_KEY");

  const accepted = [];
  for (let i = 0; i < subscribers.length; i += RESEND_BATCH_SIZE) {
    const chunk = subscribers.slice(i, i + RESEND_BATCH_SIZE);
    const emails = chunk.map((s) => {
      const unsubscribeUrl = `${publicUrl()}/unsubscribe?token=${s.token}`;
      return {
        from: NEWSLETTER_FROM || "Redly <onboarding@resend.dev>",
        to: s.email,
        subject,
        html: withFooter(rows, unsubscribeUrl),
        headers: { "List-Unsubscribe": `<${unsubscribeUrl}>` },
      };
    });

    const response = await fetch("https://api.resend.com/emails/batch", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify(emails),
    });

    if (!response.ok) {
      console.error(`Error de Resend en el lote ${i / RESEND_BATCH_SIZE + 1} (${response.status}): ${await response.text()}`);
      continue;
    }
    accepted.push(...chunk);
  }
  return accepted;
}

function subjectDate() {
  return new Date().toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "Europe/Madrid" }).replace(".", "");
}

async function sendToSubscribers(rows, subscribers) {
  return (await sendEmails(rows, subscribers, `Lo que hay que saber hoy — ${subjectDate()}`)).length;
}

// --- Orquestación -----------------------------------------------------

/** ¿Ya ha pasado la hora del envío diario (hora de Madrid)? */
function isAfterSendTime() {
  const now = new Date().toLocaleTimeString("en-GB", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit" });
  return now >= (process.env.SEND_TIME || "08:00");
}

/** Descarga titulares y pide a Claude las noticias del día (siempre nuevas, sin caché). */
async function buildContent() {
  console.log("Descargando titulares...");
  const headlines = await fetchHeadlines();
  console.log(`Titulares descargados: ${headlines.length}`);
  if (headlines.length === 0) throw new Error("No se pudo descargar ningún titular. Revisa src/feeds.js.");

  console.log("Pidiendo a Claude que elija las noticias...");
  const content = await selectStories(headlines);
  const counts = (content.sections || []).map((s) => `${s.name}: ${s.stories?.length || 0}`).join(", ");
  console.log(`Noticias elegidas → ${counts}`);
  return content;
}

/**
 * Noticias de hoy. Se generan una sola vez al día y se guardan en la base de
 * datos: el envío de las 8:00 y los correos de bienvenida usan las mismas,
 * así Claude solo se paga una vez por día.
 */
let todayInFlight = null;
async function getTodayContent() {
  const day = todayInMadrid();
  const saved = db.getIssue(day);
  if (saved) return saved;

  // Si varias peticiones llegan a la vez, todas esperan a la misma generación
  if (!todayInFlight) {
    todayInFlight = buildContent()
      .then((content) => {
        db.saveIssue(day, content);
        return content;
      })
      .finally(() => {
        todayInFlight = null;
      });
  }
  return todayInFlight;
}

/**
 * Genera y envía la newsletter de hoy.
 * Si ya se envió hoy no hace nada, salvo que se pase { force: true }.
 */
async function runDailySend({ force = false } = {}) {
  const day = todayInMadrid();
  if (!force && db.alreadySentOn(day)) {
    console.log(`La newsletter del ${day} ya se envió. Nada que hacer.`);
    return;
  }

  const subscribers = db.activeSubscribers();
  if (subscribers.length === 0) {
    // Se marca el día como hecho: quien se suscriba más tarde recibe las
    // noticias de hoy en su correo de bienvenida
    db.recordSend(day, 0);
    console.log("No hay suscriptores activos. No se envía nada hoy.");
    return;
  }

  const rows = renderNewsletter(await getTodayContent());

  console.log(`Enviando a ${subscribers.length} suscriptores...`);
  const sent = await sendToSubscribers(rows, subscribers);
  if (sent > 0) db.recordSend(day, sent); // si todo falló, se reintentará
  console.log(`Listo. Enviada a ${sent}/${subscribers.length} suscriptores.`);
}

/**
 * Correo de bienvenida. Antes de las 8:00 avisa de que hoy recibirá su primer
 * Redly; después de las 8:00 incluye las noticias de hoy para que no se las pierda.
 * Devuelve cuántos se enviaron.
 */
async function sendWelcome(subscribers) {
  if (subscribers.length === 0) return 0;

  const withIssue = isAfterSendTime();
  let rows = renderHeader() + renderWelcome({ withIssue });
  let subject = "¡Bienvenido a Redly!";
  if (withIssue) {
    rows += renderIssue(await getTodayContent());
    subject = `¡Bienvenido a Redly! Lo que hay que saber hoy — ${subjectDate()}`;
  }

  const accepted = await sendEmails(rows, subscribers, subject);
  for (const s of accepted) db.markWelcomed(s.email);
  console.log(`Bienvenida enviada a ${accepted.length}/${subscribers.length} suscriptores.`);
  return accepted.length;
}

/** Envío de prueba a una sola dirección. No toca la base de datos. */
async function sendTest(email) {
  const rows = renderNewsletter(await buildContent());

  console.log(`Enviando prueba a ${email}...`);
  const sent = await sendToSubscribers(rows, [{ email, token: "prueba" }]);
  if (sent === 0) throw new Error("Resend rechazó el envío (mira el error de arriba).");
  console.log("Listo. Revisa tu bandeja (y la carpeta de spam).");
}

/** Genera la newsletter y la guarda en un archivo HTML, sin enviar nada. */
async function preview(file) {
  const html = withFooter(renderNewsletter(await buildContent()), "#");
  require("node:fs").writeFileSync(file, `<!doctype html><meta charset="utf-8"><body style="margin:0">${html}`);
  console.log(`Vista previa guardada en ${file}`);
}

module.exports = { runDailySend, sendWelcome, sendTest, preview, todayInMadrid, isAfterSendTime };
