// Rutas /api/futbol/*: lo que necesita la web, ya traducido y simplificado.
// FootApi usa la misma estructura de datos que SofaScore (events, homeTeam, homeScore, status…).
const express = require('express');
const rateLimit = require('express-rate-limit');
const { obtener, estadoCupo, ErrorFutbol } = require('./footapi');

const router = express.Router();

router.use(rateLimit({
  windowMs: 10 * 60_000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiadas peticiones seguidas. Espera un momento.' },
}));

// Competiciones con clasificación (ids de torneo de FootApi/SofaScore).
const COMPETICIONES = {
  laliga: { id: 8, nombre: 'LaLiga' },
  champions: { id: 7, nombre: 'Champions League' },
  premier: { id: 17, nombre: 'Premier League' },
  seriea: { id: 23, nombre: 'Serie A' },
  bundesliga: { id: 35, nombre: 'Bundesliga' },
  ligue1: { id: 34, nombre: 'Ligue 1' },
  hypermotion: { id: 54, nombre: 'LaLiga Hypermotion' },
};
// Orden en la lista de partidos: primero lo que más interesa en España.
const PRIORIDAD = [8, 7, 329, 54, 679, 17034, 17, 23, 35, 34];

// ---------- Conversión de datos ----------

const equipo = (t = {}) => ({
  id: t.id ?? null,
  nombre: t.shortName || t.name || '—',
  nombreLargo: t.name || t.shortName || '—',
  codigo: t.nameCode || (t.shortName || t.name || '?').slice(0, 3).toUpperCase(),
  color: t.teamColors?.primary || null,
  colorTexto: t.teamColors?.text || null,
});

const goles = (s) => (s && (s.current ?? s.display)) ?? null;

function partido(e = {}) {
  const ut = e.tournament?.uniqueTournament ?? {};
  return {
    id: e.id,
    competicion: {
      id: ut.id ?? e.tournament?.id ?? null,
      nombre: ut.name || e.tournament?.name || 'Otras',
      pais: e.tournament?.category?.name || '',
    },
    inicio: e.startTimestamp ? e.startTimestamp * 1000 : null,
    estado: e.status?.type || 'notstarted', // notstarted | inprogress | finished | postponed | canceled…
    codigoEstado: e.status?.code ?? null, // 6 = 1.ª parte, 7 = 2.ª parte, 31 = descanso…
    textoEstado: e.status?.description || '',
    inicioPeriodo: e.time?.currentPeriodStartTimestamp ? e.time.currentPeriodStartTimestamp * 1000 : null,
    local: equipo(e.homeTeam),
    visitante: equipo(e.awayTeam),
    golesLocal: goles(e.homeScore),
    golesVisitante: goles(e.awayScore),
    descansoLocal: e.homeScore?.period1 ?? null,
    descansoVisitante: e.awayScore?.period1 ?? null,
    jornada: e.roundInfo?.round ?? null,
    estadio: e.venue?.stadium?.name || e.venue?.name || null,
    arbitro: e.referee?.name || null,
  };
}

const ordenCompeticion = (id) => {
  const i = PRIORIDAD.indexOf(id);
  return i === -1 ? 999 : i;
};

function incidencia(i = {}) {
  return {
    tipo: i.incidentType || 'otro', // goal | card | substitution | period | varDecision | injuryTime | inGamePenalty
    clase: i.incidentClass || null, // regular | penalty | ownGoal | yellow | red | yellowRed…
    minuto: i.time ?? null,
    añadido: i.addedTime && i.addedTime > 0 && i.addedTime < 900 ? i.addedTime : null,
    local: i.isHome ?? null,
    jugador: i.player?.shortName || i.player?.name || i.playerName || null,
    asistencia: i.assist1?.shortName || i.assist1?.name || null,
    entra: i.playerIn?.shortName || i.playerIn?.name || null,
    sale: i.playerOut?.shortName || i.playerOut?.name || null,
    marcador: i.homeScore != null && i.awayScore != null ? `${i.homeScore}-${i.awayScore}` : null,
    texto: i.text || null,
  };
}

const TRADUCCION_ESTADISTICAS = {
  'Ball possession': 'Posesión',
  'Expected goals': 'Goles esperados (xG)',
  'Total shots': 'Tiros',
  'Shots on target': 'Tiros a puerta',
  'Big chances': 'Ocasiones claras',
  'Corner kicks': 'Córners',
  'Fouls': 'Faltas',
  'Passes': 'Pases',
  'Accurate passes': 'Pases precisos',
  'Offsides': 'Fueras de juego',
  'Yellow cards': 'Tarjetas amarillas',
  'Red cards': 'Tarjetas rojas',
  'Goalkeeper saves': 'Paradas',
  'Tackles': 'Entradas',
};

function estadisticas(cuerpo) {
  const todas = cuerpo?.statistics?.find((s) => s.period === 'ALL') ?? cuerpo?.statistics?.[0];
  const items = (todas?.groups ?? []).flatMap((g) => g.statisticsItems ?? []);
  const vistos = new Set();
  return Object.entries(TRADUCCION_ESTADISTICAS).flatMap(([en, es]) => {
    const it = items.find((x) => x.name === en);
    if (!it || vistos.has(en)) return [];
    vistos.add(en);
    return [{
      nombre: es,
      local: String(it.home ?? ''),
      visitante: String(it.away ?? ''),
      valorLocal: Number(it.homeValue ?? parseFloat(it.home)) || 0,
      valorVisitante: Number(it.awayValue ?? parseFloat(it.away)) || 0,
    }];
  });
}

function alineacion(lado = {}) {
  const jugadores = (lado.players ?? []).map((p) => ({
    nombre: p.player?.shortName || p.player?.name || '—',
    dorsal: p.shirtNumber ?? p.jerseyNumber ?? p.player?.jerseyNumber ?? null,
    posicion: p.position || p.player?.position || '',
    suplente: !!p.substitute,
    capitan: !!p.captain,
  }));
  return {
    formacion: lado.formation || null,
    titulares: jugadores.filter((j) => !j.suplente),
    suplentes: jugadores.filter((j) => j.suplente),
  };
}

function filaClasificacion(r = {}) {
  return {
    posicion: r.position,
    equipo: equipo(r.team),
    jugados: r.matches ?? 0,
    ganados: r.wins ?? 0,
    empatados: r.draws ?? 0,
    perdidos: r.losses ?? 0,
    favor: r.scoresFor ?? 0,
    contra: r.scoresAgainst ?? 0,
    puntos: r.points ?? 0,
    zona: r.promotion?.text || null,
  };
}

// ---------- Utilidades ----------

const enVivo = (lista) => lista.some((p) => p.estado === 'inprogress');

function fechaValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const enviar = (res, r, datos) => res.json({ ...datos, actualizado: new Date(r.hora).toISOString(), datosViejos: r.viejo });

// ---------- Rutas ----------

// Partidos de un día (?fecha=AAAA-MM-DD, por defecto hoy), agrupados por competición.
router.get('/partidos', async (req, res) => {
  const hoy = new Date().toISOString().slice(0, 10);
  const fecha = fechaValida(req.query.fecha) ? req.query.fecha : hoy;
  const [y, m, d] = fecha.split('-').map(Number);
  const pasado = fecha < hoy;
  const futuro = fecha > hoy;
  const ttl = pasado ? 6 * 3600 : futuro ? 3600 : 180;
  const r = await obtener(`/api/matches/top/${d}/${m}/${y}`, ttl);
  const lista = (r.datos?.events ?? []).map(partido);
  const grupos = new Map();
  for (const p of lista) {
    const clave = p.competicion.id ?? p.competicion.nombre;
    if (!grupos.has(clave)) grupos.set(clave, { competicion: p.competicion, partidos: [] });
    grupos.get(clave).partidos.push(p);
  }
  const competiciones = [...grupos.values()]
    .map((g) => ({ ...g, partidos: g.partidos.sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0)) }))
    .sort((a, b) => ordenCompeticion(a.competicion.id) - ordenCompeticion(b.competicion.id)
      || a.competicion.nombre.localeCompare(b.competicion.nombre));
  enviar(res, r, { fecha, enVivo: enVivo(lista), total: lista.length, competiciones });
});

// Ficha de un partido: datos + goles, tarjetas y cambios.
router.get('/partido/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const detalle = await obtener(`/api/match/${id}`, 120);
  if (!detalle.datos?.event) throw new ErrorFutbol('Partido no encontrado', 404);
  const p = partido(detalle.datos.event);
  const ttl = p.estado === 'inprogress' ? 120 : p.estado === 'finished' ? 6 * 3600 : 1800;
  let incidencias = [];
  if (p.estado !== 'notstarted') {
    const inc = await obtener(`/api/match/${id}/incidents`, ttl);
    incidencias = (inc.datos?.incidents ?? []).map(incidencia).filter((i) => i.tipo !== 'injuryTime');
  }
  enviar(res, detalle, { partido: p, incidencias });
});

// Estadísticas y alineaciones: solo cuando se abre su pestaña (ahorra cupo).
router.get('/partido/:id/estadisticas', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const r = await obtener(`/api/match/${id}/statistics`, Number(req.query.vivo) ? 300 : 6 * 3600);
  enviar(res, r, { estadisticas: estadisticas(r.datos) });
});

router.get('/partido/:id/alineaciones', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const r = await obtener(`/api/match/${id}/lineups`, Number(req.query.vivo) ? 600 : 6 * 3600);
  enviar(res, r, {
    confirmadas: !!r.datos?.confirmed,
    local: alineacion(r.datos?.home),
    visitante: alineacion(r.datos?.away),
  });
});

// Clasificación de una competición (temporada actual).
router.get('/clasificacion/:comp', async (req, res) => {
  const comp = COMPETICIONES[req.params.comp];
  if (!comp) throw new ErrorFutbol('Competición no disponible', 404);
  const temporadas = await obtener(`/api/tournament/${comp.id}/seasons`, 24 * 3600);
  const temporada = temporadas.datos?.seasons?.[0];
  if (!temporada) throw new ErrorFutbol('No hay temporada disponible para esta competición', 404);
  const r = await obtener(`/api/tournament/${comp.id}/season/${temporada.id}/standings/total`, 3600);
  const tablas = (r.datos?.standings ?? []).map((t) => ({
    nombre: t.name || comp.nombre,
    filas: (t.rows ?? []).map(filaClasificacion),
  }));
  enviar(res, r, { competicion: comp.nombre, temporada: temporada.year || temporada.name || '', tablas });
});

router.get('/competiciones', (req, res) => {
  res.json(Object.entries(COMPETICIONES).map(([clave, c]) => ({ clave, nombre: c.nombre })));
});

router.get('/cupo', (req, res) => res.json(estadoCupo()));

// TEMPORAL: para ver qué estructura devuelve FootApi en las rutas de partidos por día.
// Solo devuelve nombres de campos y recuentos, y se guarda 1 hora (como mucho 3 consultas por hora).
let diagnostico = null;
router.get('/diagnostico', async (req, res) => {
  if (diagnostico && Date.now() - diagnostico.hora < 3600_000) return res.json(diagnostico);
  const d = new Date();
  const [dd, mm, yy] = [d.getUTCDate(), d.getUTCMonth() + 1, d.getUTCFullYear()];
  const iso = d.toISOString().slice(0, 10);
  const rutas = [`/api/main-events/${iso}/extended`, `/api/category/32/matches/${dd}/${mm}/${yy}`];
  const config = require('./config');
  const resultado = [];
  for (const ruta of rutas) {
    try {
      const r = await fetch(`https://${config.footapiHost}${ruta}`, {
        headers: { 'X-RapidAPI-Key': config.rapidapiKey, 'X-RapidAPI-Host': config.footapiHost },
        signal: AbortSignal.timeout(15_000),
      });
      const texto = await r.text();
      let cuerpo = null;
      try { cuerpo = JSON.parse(texto); } catch { /* no es JSON */ }
      const eventos = Array.isArray(cuerpo?.events) ? cuerpo.events : null;
      resultado.push({
        ruta, estado: r.status, bytes: texto.length,
        claves: cuerpo && typeof cuerpo === 'object' ? Object.keys(cuerpo) : null,
        eventos: eventos?.length ?? null,
        clavesEvento: eventos?.[0] ? Object.keys(eventos[0]) : null,
        ejemplo: eventos?.[0] ? `${eventos[0].tournament?.uniqueTournament?.name} · ${eventos[0].homeTeam?.name} - ${eventos[0].awayTeam?.name} · ${eventos[0].status?.type}` : null,
        inicioTexto: cuerpo ? null : texto.slice(0, 120),
      });
    } catch (err) {
      resultado.push({ ruta, error: `${err.name}: ${err.message}` });
    }
  }
  diagnostico = { hora: Date.now(), resultado };
  res.json(diagnostico);
});

module.exports = router;
module.exports.partido = partido;
module.exports.incidencia = incidencia;
module.exports.estadisticas = estadisticas;
