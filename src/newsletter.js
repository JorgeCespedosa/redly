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

// Secciones de la newsletter, en orden, y el MÁXIMO de noticias de cada una.
// Si un día no hay nada nuevo en una sección, no sale.
const SECTIONS = [
  { name: "España", emoji: "📰", max: 3 },
  { name: "Internacional", emoji: "🌍", max: 3 },
  { name: "Economía", emoji: "📈", max: 2 },
  { name: "Tecnología", emoji: "💡", max: 2 },
  { name: "Deportes", emoji: "⚽", max: 2 },
];
const MAX_STORIES = { weekday: 12, weekend: 9 }; // total de noticias en las secciones
const MAX_HEADLINE_AGE_HOURS = 36; // titulares más antiguos no se tienen en cuenta
const RECENT_DAYS = 3; // no repetir lo publicado estos días, salvo novedad real

function isWeekendInMadrid() {
  const day = new Date().toLocaleDateString("en-GB", { timeZone: "Europe/Madrid", weekday: "short" });
  return day === "Sat" || day === "Sun";
}

/** Fecha de hoy en Madrid como YYYY-MM-DD. */
function todayInMadrid() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Europe/Madrid" });
}

// --- 1. Descargar titulares -------------------------------------------

async function fetchHeadlines() {
  const parser = new Parser({ timeout: 10000, headers: { "User-Agent": "Mozilla/5.0 (Redly newsletter)" } });

  // Algunos RSS mantienen noticias de hace días: se descartan antes de coger
  // los titulares de cada medio (los que no traen fecha se mantienen)
  const minTime = Date.now() - MAX_HEADLINE_AGE_HOURS * 60 * 60 * 1000;
  const isFresh = (item) => {
    const t = Date.parse(item.isoDate || item.pubDate || "");
    return Number.isNaN(t) || t >= minTime;
  };

  const results = await Promise.allSettled(
    FEEDS.map(async (feed) => {
      const parsed = await parser.parseURL(feed.url);
      return (parsed.items || []).filter(isFresh).slice(0, MAX_ITEMS_PER_FEED).map((item) => ({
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
  comparisons: z
    .array(
      z.object({
        topic: z.string().describe("El tema en pocas palabras, p. ej. «Reforma de la vivienda»."),
        headlines: z
          .array(
            z.object({
              source: z.string().describe("Nombre del medio, exactamente como aparece en la lista."),
              title: z.string().describe("Titular COPIADO LITERALMENTE de la lista, sin cambiar ni una palabra."),
            })
          )
          .describe("Entre 2 y 4 titulares de medios distintos sobre el mismo tema."),
        common: z.string().describe("Una frase con los hechos en los que coinciden todos los medios, sin valoraciones."),
      })
    )
    .describe("Cómo lo cuenta cada uno: entre 1 y 3 noticias, de asuntos distintos, contadas por varios medios."),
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

/** Lo publicado los días anteriores, en líneas compactas para el encargo. */
function recentAsText(recent) {
  const lines = [];
  for (const { day, content } of recent) {
    for (const c of content.comparisons || []) lines.push(`[${day}] Comparativa: ${c.topic}`);
    for (const s of content.sections || []) {
      for (const story of s.stories || []) lines.push(`[${day}] ${s.name}: ${story.title}`);
    }
  }
  return lines.join("\n");
}

async function selectStories(headlines, recent = []) {
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta la variable de entorno ANTHROPIC_API_KEY");
  const client = new Anthropic();

  const weekend = isWeekendInMadrid();
  const maxTotal = weekend ? MAX_STORIES.weekend : MAX_STORIES.weekday;
  const plan = SECTIONS.map((s) => `- ${s.name}: hasta ${s.max}`).join("\n");
  const systemPrompt = `Eres el editor jefe de Redly, una newsletter diaria de noticias en español cuyo lema es «noticias sin ruido». Recibes los titulares de hoy de muchos periódicos y eliges solo lo que un lector informado necesita saber hoy.

Secciones y número MÁXIMO de noticias de cada una:
${plan}
En total, como mucho ${maxTotal} noticias${weekend ? " (es fin de semana: hay menos actualidad, apunta a 8)" : ""}. Menos es mejor que rellenar.

Reglas de selección:
- Nunca rellenes. Si una sección no tiene ninguna noticia nueva y relevante, déjala sin noticias: es más honesto que rellenarla.
- No repitas noticias ya publicadas en los días anteriores (lista de abajo) salvo que haya una novedad real; en ese caso, cuenta solo lo nuevo.
- Un mismo asunto (p. ej. la vivienda) no puede ocupar más de 2 piezas en todo el correo, contando comparativas y noticias. Aunque sea el tema del día, el lector necesita variedad.
- Si varios medios cuentan lo mismo, es una sola noticia con todas sus fuentes.
- Cada noticia va en una única sección. Descarta contenido patrocinado, ofertas, horóscopos y artículos de opinión.
- Puedes usar titulares de cualquier fuente para cualquier sección si encaja mejor (p. ej. una noticia internacional de El País).
- Escribe en español (traduce si la fuente está en inglés), con tono claro y neutral.
- Resúmenes breves: como mucho 2-3 frases cortas (unas 50 palabras). El lector tiene el enlace para ampliar.

«Cómo lo cuenta cada uno» (comparisons): entre 1 y 3 noticias del día que varios medios titulen con enfoques claramente distintos.
- Cada una de un asunto distinto: nunca dos aspectos del mismo tema.
- Una noticia que va en una comparativa NO se repite en las secciones de abajo.
- Copia cada titular literalmente de la lista, con el nombre del medio tal cual. No inventes, resumas ni retoques titulares.
- Usa solo medios en español y elige medios de líneas editoriales diferentes para que se aprecie el contraste.
- En "common" escribe solo hechos en los que coinciden todos, sin opinar ni juzgar qué medio tiene razón.
- Si no hay contraste real, pon menos comparativas: una buena vale más que tres flojas.`;

  const recentText = recentAsText(recent);
  const userContent =
    `Titulares de hoy:\n\n${JSON.stringify(headlines)}` +
    (recentText ? `\n\nYa publicado en los días anteriores (no lo repitas salvo novedad real):\n${recentText}` : "");

  const response = await client.beta.messages.parse({
    model: ANTHROPIC_MODEL,
    max_tokens: 16000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default", // si el modelo rechaza la petición, la reintenta con otro automáticamente
    output_config: { effort: "low", format: zodOutputFormat(NewsletterSchema) },
    system: systemPrompt,
    messages: [{ role: "user", content: userContent }],
  });

  if (response.stop_reason === "refusal") throw new Error("Claude rechazó generar la newsletter.");
  const { input_tokens, output_tokens } = response.usage;
  const cost = (input_tokens * PRICE_PER_MTOK.input + output_tokens * PRICE_PER_MTOK.output) / 1e6;
  console.log(`Tokens: ${input_tokens} entrada / ${output_tokens} salida → coste aprox. ${cost.toFixed(3)} $`);

  if (response.stop_reason === "max_tokens") throw new Error("La respuesta de Claude se cortó (max_tokens).");
  if (!response.parsed_output) throw new Error("Claude no devolvió las noticias en el formato esperado");

  const content = response.parsed_output;
  content.comparisons = verifiedComparisons(content.comparisons, headlines);
  content.sections = editorialFilters(content, recent, maxTotal);
  return content;
}

const norm = (t) => String(t || "").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Solo se publican titulares que existen tal cual en los RSS de ese medio:
 * así nunca se atribuye a un periódico un titular que no ha escrito.
 * A cada titular se le añade su enlace (sirve para no repetir la noticia abajo).
 * Se descartan las comparativas que se quedan con menos de 2 medios.
 */
function verifiedComparisons(comparisons, headlines) {
  const real = new Map(headlines.map((h) => [`${norm(h.fuente)}|${norm(h.titulo)}`, h.link]));

  return (comparisons || [])
    .map((c) => {
      const seen = new Set();
      const ok = [];
      for (const h of c.headlines || []) {
        const source = norm(h.source);
        const key = `${source}|${norm(h.title)}`;
        if (seen.has(source) || !real.has(key)) continue;
        seen.add(source);
        ok.push({ ...h, link: real.get(key) });
      }
      return { ...c, headlines: ok.slice(0, 4) };
    })
    .filter((c) => c.headlines.length >= 2)
    .slice(0, 3);
}

/**
 * Reglas que no se dejan solo en manos de Claude:
 * - una noticia de una comparativa no se repite en las secciones;
 * - no se repite una noticia (mismo enlace) publicada los días anteriores;
 * - máximo por sección y total; las secciones vacías no salen.
 */
function editorialFilters(content, recent, maxTotal) {
  const usedLinks = new Set();
  for (const c of content.comparisons || []) for (const h of c.headlines) if (h.link) usedLinks.add(h.link);
  for (const { content: old } of recent) {
    for (const s of old.sections || []) for (const story of s.stories || []) if (story.link) usedLinks.add(story.link);
  }

  const maxBySection = Object.fromEntries(SECTIONS.map((s) => [s.name, s.max]));
  let dropped = 0;
  const sections = (content.sections || [])
    .map((s) => {
      const fresh = (s.stories || []).filter((story) => {
        const repeated = usedLinks.has(story.link);
        if (repeated) dropped++;
        else usedLinks.add(story.link); // tampoco dos veces el mismo enlace hoy
        return !repeated;
      });
      return { ...s, stories: fresh.slice(0, maxBySection[s.name] ?? 2) };
    })
    .filter((s) => s.stories.length > 0);

  // Tope total: se recorta de la sección con más noticias, empezando por la última de cada una
  let total = sections.reduce((n, s) => n + s.stories.length, 0);
  while (total > maxTotal) {
    const biggest = sections.reduce((a, b) => (b.stories.length > a.stories.length ? b : a));
    biggest.stories.pop();
    total--;
  }
  if (dropped) console.log(`Filtro editorial: ${dropped} noticia(s) repetida(s) descartada(s).`);
  return sections.filter((s) => s.stories.length > 0);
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
function renderIssue({ intro, sections, comparisons }) {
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
      <tr><td class="px" style="padding:36px 32px 28px;background:#ffffff">
        <p style="margin:0 0 6px;font:13px Arial,Helvetica,sans-serif;color:#8a8279">${esc(today.charAt(0).toUpperCase() + today.slice(1))}</p>
        <h1 style="margin:0 0 10px;font:bold 28px/1.2 Georgia,serif;color:${INK}">Lo que hay que saber hoy</h1>
        <p style="margin:0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#6b645c">${esc(intro)}</p>
      </td></tr>${renderComparisons(comparisons)}
      <tr><td class="px" style="padding:0 32px 16px;background:#ffffff">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${sectionsHtml}</table>
      </td></tr>`;
}

/** "Cómo lo cuenta cada uno": la misma noticia titulada por varios medios.
 *  Franja crema a todo el ancho del correo, sin cajas anidadas, para que en
 *  móvil los titulares tengan sitio. */
function renderComparisons(comparisons) {
  if (!comparisons?.length) return "";

  const items = comparisons
    .map(
      (c, i) => `
        <tr><td style="padding:${i === 0 ? "20px" : "28px"} 0 0">
          <p style="margin:0 0 4px;font:bold 19px/1.3 Georgia,serif;color:${INK}">${esc(c.topic)}</p>
          ${c.headlines
            .map(
              (h) => `
          <p style="margin:0;padding:12px 0;border-bottom:1px solid #e6dfd3;font:16px/1.45 Georgia,'Times New Roman',serif;color:${INK}">
            <span style="display:block;margin-bottom:3px;font:bold 11px/1.4 Arial,Helvetica,sans-serif;letter-spacing:1px;text-transform:uppercase;color:#8a8279">${esc(h.source)}</span>
            ${esc(h.title)}
          </p>`
            )
            .join("")}
          <p style="margin:12px 0 0;font:14px/1.55 Arial,Helvetica,sans-serif;color:#3d3833"><b style="color:${RED}">En lo que coinciden:</b> ${esc(c.common)}</p>
        </td></tr>`
    )
    .join("");

  return `
      <tr><td class="px" style="padding:28px 32px 32px;background:${CREAM};border-top:1px solid #e6dfd3;border-bottom:1px solid #e6dfd3">
        <span style="font:bold 12px/1 Arial,Helvetica,sans-serif;letter-spacing:1.5px;text-transform:uppercase;color:${RED}">⚖️&nbsp; Cómo lo cuenta cada uno</span>
        <p style="margin:8px 0 0;font:14px/1.5 Arial,Helvetica,sans-serif;color:#6b645c">La misma noticia, titulada por distintos medios. Tú decides.</p>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0">${items}</table>
      </td></tr>`;
}

/** Mensaje de bienvenida. Si ya hay noticias de hoy, las presenta debajo. */
function renderWelcome({ withIssue }) {
  const next = withIssue
    ? "Como te has suscrito después del envío de las 8:00, aquí tienes las noticias de hoy para que no te pierdas nada. A partir de mañana te llegarán cada día a las 8:00."
    : "Hoy a las 8:00 recibirás tu primer Redly, y a partir de ahí, cada mañana a la misma hora.";
  return `
      <tr><td class="px" style="padding:36px 32px ${withIssue ? "28px" : "36px"};background:#ffffff;${withIssue ? "border-bottom:1px solid #eee7dc;" : ""}">
        <h1 style="margin:0 0 12px;font:bold 26px/1.2 Georgia,serif;color:${INK}">¡Gracias por suscribirte!</h1>
        <p style="margin:0 0 10px;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3d3833">Cada mañana leemos 25 periódicos por ti y te enviamos lo que hay que saber del día, sin ruido y en cinco minutos de lectura.</p>
        <p style="margin:0;font:16px/1.6 Arial,Helvetica,sans-serif;color:#3d3833">${next}</p>
      </td></tr>`;
}

/** Email completo: marco, cabecera + noticias y pie crema con el enlace de baja bien separado. */
const MOBILE_CSS = `<style>
  @media (max-width: 620px) {
    .outer { padding: 0 !important; }
    .card { border-radius: 0 !important; }
    .px { padding-left: 20px !important; padding-right: 20px !important; }
  }
</style>`;

function withFooter(rows, unsubscribeUrl) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">${MOBILE_CSS}</head><body style="margin:0;padding:0">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ebe6de">
  <tr><td class="outer" align="center" style="padding:24px 12px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" class="card" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden">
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
  </table>
</body></html>`;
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
  const recent = db.recentIssues(todayInMadrid(), RECENT_DAYS);
  if (recent.length) console.log(`Memoria: ${recent.length} día(s) anteriores para no repetir (${recent.map((r) => r.day).join(", ")}).`);
  const content = await selectStories(headlines, recent);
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
  require("node:fs").writeFileSync(file, html);
  console.log(`Vista previa guardada en ${file}`);
}

module.exports = { runDailySend, sendWelcome, sendTest, preview, todayInMadrid, isAfterSendTime };
