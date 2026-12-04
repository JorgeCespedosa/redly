// Datos de fútbol de football-data.org (plan gratuito: 10 consultas por minuto, sin tope diario).
// https://www.football-data.org/documentation/quickstart
//
// Una sola consulta trae todos los partidos de la temporada de una competición, con su resultado.
// Se guarda en memoria y en la base de datos (para no perderla cuando Render duerme el servidor):
//   - si hay partidos en juego o recién terminados sin resultado: se refresca cada 10 minutos;
//   - si no: cada 6 horas.
// Si el proveedor falla, se siguen usando los últimos datos guardados.
// En el plan gratuito los resultados llegan con algo de retraso: para una porra no importa.
const config = require('./config');
const { obtenerAlmacen } = require('./almacen');

const COMPETICIONES = {
  PD: 'LaLiga',
  CL: 'Champions League',
  PL: 'Premier League',
  SA: 'Serie A',
  BL1: 'Bundesliga',
  FL1: 'Ligue 1',
};

const MINUTO = 60_000;
const TTL_ACTIVO = 10 * MINUTO;
const TTL_NORMAL = 6 * 60 * MINUTO;
// Si la consulta falla, no se vuelve a intentar hasta pasado este tiempo.
const ESPERA_TRAS_FALLO = 2 * MINUTO;

class ErrorPorra extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

// ---------- Límite de consultas por minuto ----------

let ventana = [];
function hayCupo() {
  const ahora = Date.now();
  ventana = ventana.filter((t) => ahora - t < MINUTO);
  return ventana.length < config.maxConsultasMinuto;
}

// ---------- Conversión ----------

const ESTADOS = {
  SCHEDULED: 'pendiente',
  TIMED: 'pendiente',
  IN_PLAY: 'jugando',
  PAUSED: 'jugando',
  LIVE: 'jugando',
  FINISHED: 'terminado',
  AWARDED: 'terminado',
  POSTPONED: 'aplazado',
  SUSPENDED: 'aplazado',
  CANCELLED: 'cancelado',
};

const FASES = {
  REGULAR_SEASON: null,
  LEAGUE_STAGE: null,
  PLAYOFFS: 'Play-off',
  LAST_32: 'Dieciseisavos',
  LAST_16: 'Octavos',
  QUARTER_FINALS: 'Cuartos',
  SEMI_FINALS: 'Semifinales',
  FINAL: 'Final',
};

const equipo = (t = {}) => ({
  id: t.id ?? null,
  nombre: t.shortName || t.name || 'Por decidir',
  codigo: t.tla || (t.shortName || t.name || '?').slice(0, 3).toUpperCase(),
  escudo: typeof t.crest === 'string' && t.crest.startsWith('https://') ? t.crest : null,
});

// Para la porra cuenta el resultado de los 90 minutos (sin prórroga ni penaltis).
function goles(score = {}) {
  const s = score.regularTime ?? score.fullTime ?? {};
  return { local: s.home ?? null, visitante: s.away ?? null };
}

function claveRonda(m) {
  return `${m.stage || 'REGULAR_SEASON'}-${m.matchday ?? 0}`;
}

function nombreRonda(stage, matchday) {
  const fase = FASES[stage];
  if (fase === null || fase === undefined) {
    if (matchday) return `Jornada ${matchday}`;
    return stage ? stage.replace(/_/g, ' ').toLowerCase() : 'Partidos';
  }
  if (fase === 'Final') return fase;
  return matchday === 1 ? `${fase} · ida` : matchday === 2 ? `${fase} · vuelta` : fase;
}

function partido(m = {}) {
  return {
    id: m.id,
    inicio: m.utcDate ? Date.parse(m.utcDate) : null,
    estado: ESTADOS[m.status] || 'pendiente',
    ronda: claveRonda(m),
    nombreRonda: nombreRonda(m.stage, m.matchday),
    local: equipo(m.homeTeam),
    visitante: equipo(m.awayTeam),
    goles: goles(m.score),
  };
}

// ---------- Obtener los partidos ----------

const memoria = new Map(); // código -> { hora, partidos, fallo }
const enCurso = new Map();

function activa(partidos, ahora = Date.now()) {
  return partidos.some((p) => p.estado === 'jugando'
    // empezado (o a punto) y aún sin resultado: los datos gratis llegan con retraso
    || (p.estado === 'pendiente' && p.inicio && p.inicio - 5 * MINUTO < ahora && ahora - p.inicio < 6 * 60 * MINUTO));
}

function caducado(guardado) {
  if (!guardado) return true;
  const ahora = Date.now();
  if (guardado.fallo && ahora - guardado.fallo < ESPERA_TRAS_FALLO) return false;
  const ttl = activa(guardado.partidos, ahora) ? TTL_ACTIVO : TTL_NORMAL;
  return ahora - guardado.hora > ttl;
}

async function consultar(codigo) {
  if (!config.footballDataToken) throw new ErrorPorra('Los datos de fútbol todavía no están activados.', 503);
  if (!hayCupo()) throw new ErrorPorra('Demasiadas consultas seguidas al proveedor.', 503);
  ventana.push(Date.now());
  let r;
  try {
    r = await fetch(`${config.footballDataUrl}/v4/competitions/${codigo}/matches`, {
      headers: { 'X-Auth-Token': config.footballDataToken },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    console.error('football-data', codigo, err.name, err.message);
    throw new ErrorPorra('No se ha podido conectar con el proveedor de datos.', 504);
  }
  if (!r.ok) {
    const texto = await r.text().catch(() => '');
    console.error('football-data', codigo, r.status, texto.slice(0, 200));
    if (r.status === 429) ventana = Array(config.maxConsultasMinuto).fill(Date.now());
    throw new ErrorPorra('El proveedor de datos no responde. Vuelve a probar en un momento.', 502);
  }
  const cuerpo = await r.json();
  return (cuerpo.matches ?? []).map(partido).filter((p) => p.id != null);
}

async function refrescar(codigo, guardado) {
  try {
    const partidos = await consultar(codigo);
    const nuevo = { hora: Date.now(), partidos };
    memoria.set(codigo, nuevo);
    await obtenerAlmacen().guardarCompeticion(codigo, nuevo).catch((err) => console.error('guardar competición', err.message));
    return nuevo;
  } catch (err) {
    if (guardado) {
      const viejo = { ...guardado, fallo: Date.now() };
      memoria.set(codigo, viejo);
      return viejo;
    }
    throw err;
  }
}

/** Partidos de la temporada actual de una competición: { hora, partidos }. */
async function partidosDe(codigo) {
  if (!COMPETICIONES[codigo]) throw new ErrorPorra('Competición no disponible', 404);
  let guardado = memoria.get(codigo);
  if (!guardado) {
    const enBase = await obtenerAlmacen().competicion(codigo).catch(() => null);
    if (enBase?.partidos) {
      guardado = { hora: enBase.hora, partidos: enBase.partidos };
      memoria.set(codigo, guardado);
    }
  }
  if (!caducado(guardado)) return guardado;
  if (!enCurso.has(codigo)) enCurso.set(codigo, refrescar(codigo, guardado).finally(() => enCurso.delete(codigo)));
  return enCurso.get(codigo);
}

module.exports = { COMPETICIONES, partidosDe, partido, ErrorPorra, _memoria: memoria };
