// Avisos en el móvil (Web Push) de goles, tarjetas, inicio y final de los equipos favoritos.
//
// - Las suscripciones y las claves VAPID se guardan en MongoDB (MONGO_URI). Sin MONGO_URI los avisos
//   quedan desactivados y la web no ofrece el botón.
// - Un vigilante revisa cada minuto los partidos de los equipos seguidos: busca sus partidos de hoy
//   (con caché de 30 min) y, si alguno está en juego, sus incidencias (caché de directo, la misma que
//   usa la ficha del partido). Lo nuevo desde la última vuelta se envía como aviso.
// - Render gratis se duerme sin visitas: mientras haya un partido seguido en juego o a punto de empezar,
//   el servidor se llama a sí mismo cada 10 min para seguir despierto.
const express = require('express');
const rateLimit = require('express-rate-limit');
const webpush = require('web-push');
const { MongoClient } = require('mongodb');
const { obtener } = require('./footapi');
const config = require('./config');

const MONGO_URI = process.env.MONGO_URI || '';
const MONGO_DB = process.env.MONGO_DB || 'redly';
const URL_PROPIA = process.env.RENDER_EXTERNAL_URL || process.env.URL_PUBLICA || '';
const MAX_EQUIPOS = 40; // por suscripción
const TIPOS = ['goles', 'rojas', 'amarillas', 'inicioFinal'];

let db = null;
let clavePublica = null;
let listo = null; // promesa de arranque

async function arrancar() {
  if (!MONGO_URI) return false;
  const cliente = new MongoClient(MONGO_URI, { serverSelectionTimeoutMS: 8000 });
  await cliente.connect();
  db = cliente.db(MONGO_DB);
  // Claves VAPID: se generan una vez y se guardan (si cambiasen, las suscripciones dejarían de valer).
  const conf = db.collection('config');
  let vapid = await conf.findOne({ _id: 'vapid' });
  if (!vapid) {
    const k = webpush.generateVAPIDKeys();
    vapid = { _id: 'vapid', publica: k.publicKey, privada: k.privateKey };
    await conf.insertOne(vapid).catch(async () => { vapid = await conf.findOne({ _id: 'vapid' }); });
  }
  webpush.setVapidDetails('mailto:avisos@redly.es', vapid.publica, vapid.privada);
  clavePublica = vapid.publica;
  await db.collection('suscripciones').createIndex({ endpoint: 1 }, { unique: true });
  setInterval(() => vigilar().catch((e) => console.error('avisos:', e.message)), 60_000);
  setTimeout(() => vigilar().catch(() => {}), 5_000);
  console.log('Avisos activados');
  return true;
}

function iniciar() {
  listo = arrancar().catch((e) => { console.error('Avisos desactivados:', e.message); return false; });
  return listo;
}

// ---------- API para la web ----------

const router = express.Router();
router.use(express.json({ limit: '8kb' }));
router.use(rateLimit({ windowMs: 60_000, limit: 30, standardHeaders: true, legacyHeaders: false }));

router.get('/clave', async (req, res) => {
  await listo;
  if (!clavePublica) return res.status(503).json({ error: 'Avisos no disponibles' });
  res.json({ clave: clavePublica });
});

const limpiarSuscripcion = (s) => {
  if (!s || typeof s.endpoint !== 'string' || !/^https:\/\//.test(s.endpoint) || s.endpoint.length > 1000) return null;
  const k = s.keys || {};
  if (typeof k.p256dh !== 'string' || typeof k.auth !== 'string') return null;
  return { endpoint: s.endpoint, keys: { p256dh: k.p256dh.slice(0, 200), auth: k.auth.slice(0, 100) } };
};

router.post('/suscripcion', async (req, res) => {
  await listo;
  if (!db) return res.status(503).json({ error: 'Avisos no disponibles' });
  const sus = limpiarSuscripcion(req.body?.suscripcion);
  if (!sus) return res.status(400).json({ error: 'Suscripción no válida' });
  const equipos = [...new Set((req.body?.equipos ?? []).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, MAX_EQUIPOS);
  const tipos = Object.fromEntries(TIPOS.map((t) => [t, req.body?.tipos?.[t] !== false && (t !== 'amarillas' || req.body?.tipos?.[t] === true)]));
  await db.collection('suscripciones').updateOne(
    { endpoint: sus.endpoint },
    { $set: { ...sus, equipos, tipos, actualizada: new Date() }, $setOnInsert: { creada: new Date() } },
    { upsert: true },
  );
  res.json({ ok: true, equipos: equipos.length });
});

// Aviso de prueba, para comprobar que llegan.
router.post('/prueba', async (req, res) => {
  await listo;
  if (!db) return res.status(503).json({ error: 'Avisos no disponibles' });
  const s = await db.collection('suscripciones').findOne({ endpoint: req.body?.endpoint });
  if (!s) return res.status(404).json({ error: 'No encuentro tu suscripción. Quita los avisos y vuelve a activarlos.' });
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys },
      JSON.stringify({ titulo: '⚽ Aviso de prueba', cuerpo: 'Así te llegarán los goles de tus equipos.', url: '/', etiqueta: 'prueba' }), { TTL: 60 });
    res.json({ ok: true });
  } catch (e) {
    res.status(502).json({ error: `El servicio de avisos del navegador respondió ${e.statusCode || 'con un error'}.` });
  }
});

router.delete('/suscripcion', async (req, res) => {
  await listo;
  if (!db) return res.status(503).json({ error: 'Avisos no disponibles' });
  const endpoint = req.body?.endpoint;
  if (typeof endpoint === 'string') await db.collection('suscripciones').deleteOne({ endpoint });
  res.json({ ok: true });
});

// ---------- Vigilante ----------

// Por partido: incidencias ya avisadas y último estado conocido (en memoria; tras reiniciar,
// la primera vuelta solo apunta lo que hay, sin avisar de lo viejo).
const vistos = new Map(); // idPartido -> { claves:Set, estado, visto:number }

const claveIncidencia = (i) => [i.incidentType, i.incidentClass, i.time, i.addedTime, i.player?.id ?? i.player?.name, i.isHome].join('|');

function textoIncidencia(i, ev) {
  const local = ev.homeTeam?.shortName || ev.homeTeam?.name;
  const visit = ev.awayTeam?.shortName || ev.awayTeam?.name;
  const min = i.time != null ? `${i.time}${i.addedTime > 0 && i.addedTime < 900 ? `+${i.addedTime}` : ''}'` : '';
  const equipo = i.isHome ? local : visit;
  const jugador = i.player?.shortName || i.player?.name || '';
  if (i.incidentType === 'goal') {
    const marcador = `${local} ${i.homeScore ?? ev.homeScore?.current ?? ''}-${i.awayScore ?? ev.awayScore?.current ?? ''} ${visit}`;
    const extra = i.incidentClass === 'penalty' ? ' (penalti)' : i.incidentClass === 'ownGoal' ? ' (en propia)' : '';
    return { tipo: 'goles', titulo: `⚽ ¡Gol del ${equipo}! ${min}`, cuerpo: `${marcador}${jugador ? ` · ${jugador}${extra}` : extra}` };
  }
  if (i.incidentType === 'card') {
    const roja = i.incidentClass === 'red' || i.incidentClass === 'yellowRed';
    return {
      tipo: roja ? 'rojas' : 'amarillas',
      titulo: `${roja ? '🟥 Roja' : '🟨 Amarilla'}${i.incidentClass === 'yellowRed' ? ' (doble amarilla)' : ''} ${min}`,
      cuerpo: `${jugador ? `${jugador} (${equipo})` : equipo} · ${local} - ${visit}`,
    };
  }
  if (i.incidentType === 'varDecision' && /goal/i.test(i.incidentClass || i.text || '') && /disallow|cancel|no goal/i.test(`${i.incidentClass} ${i.text}`)) {
    return { tipo: 'goles', titulo: `❌ Gol anulado por el VAR ${min}`, cuerpo: `${local} - ${visit}` };
  }
  return null;
}

async function enviarA(subs, aviso, ev) {
  const carga = JSON.stringify({ titulo: aviso.titulo, cuerpo: aviso.cuerpo, url: `/partido/${ev.id}`, etiqueta: `p${ev.id}-${aviso.tipo}` });
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, carga, { TTL: 600, urgency: 'high' });
    } catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await db.collection('suscripciones').deleteOne({ endpoint: s.endpoint });
    }
  }));
}

const despierto = { hasta: 0 };

async function vigilar() {
  // Con el plan gratis de FootApi (50 consultas/día) no hay cupo para vigilar partidos.
  if (!db || config.maxConsultasDia < 1000) return;
  const subs = await db.collection('suscripciones').find({ 'equipos.0': { $exists: true } }).toArray();
  if (!subs.length) return;
  const equipos = [...new Set(subs.flatMap((s) => s.equipos))];
  const ahora = Date.now() / 1000;

  // Partidos de hoy de los equipos seguidos (próximos + último, para cazar los que están en juego).
  const partidos = new Map();
  for (const id of equipos) {
    for (const tramo of ['next', 'previous']) {
      const r = await obtener(`/api/team/${id}/matches/${tramo}/0`, (d) => ((d?.events ?? []).some((e) => e.status?.type === 'inprogress') ? 60 : 1800)).catch(() => null);
      for (const e of r?.datos?.events ?? []) {
        const cerca = e.status?.type === 'inprogress' || Math.abs((e.startTimestamp ?? 0) - ahora) < 3 * 3600;
        if (cerca) partidos.set(e.id, e);
      }
    }
  }

  let hayActividad = false;
  for (const ev of partidos.values()) {
    const tipo = ev.status?.type;
    const empieza = (ev.startTimestamp ?? 0) - ahora;
    if (tipo === 'inprogress' || (tipo === 'notstarted' && empieza < 2 * 3600)) hayActividad = true;
    if (tipo !== 'inprogress' && tipo !== 'finished') {
      if (!vistos.has(ev.id)) vistos.set(ev.id, { claves: new Set(), estado: tipo, visto: Date.now() });
      continue;
    }
    const interesados = subs.filter((s) => s.equipos.includes(ev.homeTeam?.id) || s.equipos.includes(ev.awayTeam?.id));
    if (!interesados.length) continue;

    // Estado actualizado del partido (marcador y fase) e incidencias, con la caché de directo.
    const det = await obtener(`/api/match/${ev.id}`, (d) => (d?.event?.status?.type === 'inprogress' ? 30 : 600)).catch(() => null);
    const e = det?.datos?.event ?? ev;
    const estado = e.status?.type;
    const inc = estado === 'inprogress' || estado === 'finished'
      ? await obtener(`/api/match/${ev.id}/incidents`, estado === 'inprogress' ? 30 : 600).catch(() => null)
      : null;
    const lista = inc?.datos?.incidents ?? [];

    const previo = vistos.get(ev.id);
    const nuevo = !previo;
    const registro = previo ?? { claves: new Set(), estado: null, visto: Date.now() };
    vistos.set(ev.id, registro);
    registro.visto = Date.now();
    const local = e.homeTeam?.shortName || e.homeTeam?.name;
    const visit = e.awayTeam?.shortName || e.awayTeam?.name;

    const conTipo = (t) => interesados.filter((s) => s.tipos?.[t]);
    // Inicio y final
    if (!nuevo && registro.estado === 'notstarted' && estado === 'inprogress') {
      await enviarA(conTipo('inicioFinal'), { tipo: 'inicio', titulo: '▶️ Empieza el partido', cuerpo: `${local} - ${visit}` }, e);
    }
    if (!nuevo && registro.estado === 'inprogress' && estado === 'finished') {
      await enviarA(conTipo('inicioFinal'), { tipo: 'final', titulo: '🏁 Final', cuerpo: `${local} ${e.homeScore?.current ?? ''}-${e.awayScore?.current ?? ''} ${visit}` }, e);
    }
    // Un partido que ya estaba empezado la primera vez que lo vemos: solo se apunta lo que hay.
    const soloApuntar = nuevo && estado !== 'notstarted' && (ahora - (e.startTimestamp ?? ahora)) > 5 * 60;
    for (const i of [...lista].reverse()) {
      const k = claveIncidencia(i);
      if (registro.claves.has(k)) continue;
      registro.claves.add(k);
      if (soloApuntar) continue;
      const aviso = textoIncidencia(i, e);
      if (aviso) await enviarA(conTipo(aviso.tipo), aviso, e);
    }
    registro.estado = estado;
  }

  // Limpieza de partidos viejos en memoria.
  for (const [id, r] of vistos) if (Date.now() - r.visto > 12 * 3600_000) vistos.delete(id);

  // Seguir despierto mientras haya algo que vigilar (Render gratis se duerme a los 15 min sin visitas).
  if (hayActividad) despierto.hasta = Date.now() + 30 * 60_000;
}

setInterval(() => {
  if (URL_PROPIA && Date.now() < despierto.hasta) fetch(`${URL_PROPIA}/api/salud`).catch(() => {});
}, 10 * 60_000).unref();

module.exports = { router, iniciar };
