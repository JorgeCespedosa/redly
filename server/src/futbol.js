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

// ---------- Cuánto vale cada respuesta (segundos) ----------
// Con el plan Pro (15.000 consultas/día) lo que está en juego se refresca casi al momento.
const SEG = { vivo: 30, pronto: 60, hoy: 600, futuro: 3600, pasado: 6 * 3600 };

// Lista de partidos: si alguno está en juego o empieza en menos de 20 minutos, se refresca a menudo.
function ttlLista(datos) {
  const ahora = Date.now() / 1000;
  const eventos = datos?.events ?? [];
  if (eventos.some((e) => e.status?.type === 'inprogress')) return SEG.vivo;
  if (eventos.some((e) => e.status?.type === 'notstarted' && e.startTimestamp && e.startTimestamp - ahora < 20 * 60 && ahora - e.startTimestamp < 3 * 3600)) return SEG.pronto;
  return SEG.hoy;
}

// Un partido: en juego, casi al momento; terminado, apenas cambia.
function ttlPartido(evento) {
  const tipo = evento?.status?.type;
  if (tipo === 'inprogress') return SEG.vivo;
  if (tipo === 'finished' || tipo === 'canceled') return SEG.pasado;
  const falta = (evento?.startTimestamp ?? 0) - Date.now() / 1000;
  return falta < 20 * 60 ? SEG.pronto : 1800;
}

// ---------- Conversión de datos ----------

const equipo = (t = {}) => ({
  id: t.id ?? null,
  nombre: t.shortName || t.name || '—',
  nombreLargo: t.name || t.shortName || '—',
  codigo: t.nameCode || (t.shortName || t.name || '?').slice(0, 3).toUpperCase(),
  color: t.teamColors?.primary || null,
  colorSecundario: t.teamColors?.secondary || null,
  colorTexto: t.teamColors?.text || null,
});

const goles = (s) => (s && (s.current ?? s.display)) ?? null;

function partido(e = {}) {
  const ut = e.tournament?.uniqueTournament ?? {};
  return {
    id: e.id,
    competicion: {
      id: ut.id ?? e.tournament?.id ?? null,
      nombre: (ut.name || e.tournament?.name || 'Otras').replace(/,?\s*Group\s+(\w+)/i, ' · Grupo $1'),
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

// Competiciones que nunca se enseñan: femenino, juveniles y filiales jóvenes.
const NUNCA = /women|femen|\bliga f\b|wsl|frauen|féminine|\bu-?\d{2}\b|sub-?\d{2}|youth|juvenil|primavera|junior|division de honor|división de honor|premier league 2/i;
// Categorías modestas: fuera de la vista general, pero sí en «Castilla y León» si juega un equipo de allí.
const MODESTAS = /reserve|amateur|regional|preferente|tercera|segunda federaci|national league|oberliga|regionalliga|national 2|national 3|serie d/i;
const textoComp = (p) => `${p.competicion.nombre} ${p.competicion.pais}`;
const interesa = (p) => !NUNCA.test(textoComp(p)) && !MODESTAS.test(textoComp(p));

// Equipos de Castilla y León (por nombre, tal y como los llama FootApi/SofaScore).
const CYL = /valladolid|burgos|cultural leonesa|leon[eé]s\b|ponferradina|mirand[eé]s|salamanca|unionistas|zamora|numancia|guijuelo|real [áa]vila|segoviana|palencia|cristo atl|astorga|tordesillas|arandina|bembibre|medinense|uxama|la granja|santa marta|villaralbo|becerril|virgen del camino|bupolsa|colegios diocesanos/i;
const esCyL = (e) => CYL.test(`${e.nombre} ${e.nombreLargo ?? ''}`);
const deCyL = (p) => !NUNCA.test(textoComp(p)) && (esCyL(p.local) || esCyL(p.visitante));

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

// Todo lo que es «un día» en Redly es un día en España (Europe/Madrid), no en hora universal.
const formatoDia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' });
const diaMadrid = (ms = Date.now()) => formatoDia.format(new Date(ms));

function fechaValida(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s || '')) return null;
  const d = new Date(`${s}T12:00:00Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

const enviar = (res, r, datos) => res.json({ ...datos, actualizado: new Date(r.hora).toISOString(), datosViejos: r.viejo });

// ---------- Rutas ----------

// Países (categorías de FootApi/SofaScore). «Europa» son las competiciones de clubes de la UEFA.
const PAISES = {
  espana: 32,
  europa: 1465,
  inglaterra: 1,
  italia: 31,
  alemania: 30,
  francia: 7,
  cyl: 32, // misma consulta que España (comparte caché): solo partidos de equipos de Castilla y León
};

// Partidos de un día y un país (?fecha=AAAA-MM-DD&pais=espana), agrupados por competición.
// Una sola consulta a FootApi por país y día.
router.get('/partidos', async (req, res) => {
  const hoy = diaMadrid();
  const fecha = fechaValida(req.query.fecha) ? req.query.fecha : hoy;
  const pais = PAISES[req.query.pais] ? req.query.pais : 'espana';
  const [y, m, d] = fecha.split('-').map(Number);
  const pasado = fecha < hoy;
  const futuro = fecha > hoy;
  const ttl = pasado ? SEG.pasado : futuro ? SEG.futuro : ttlLista;
  const r = await obtener(`/api/category/${PAISES[pais]}/matches/${d}/${m}/${y}`, ttl);
  // FootApi incluye partidos de la tarde anterior y de la mañana siguiente: solo los de este día en España.
  const lista = (r.datos?.events ?? []).map(partido).filter((p) => (!p.inicio || diaMadrid(p.inicio) === fecha) && (pais === 'cyl' ? deCyL(p) : interesa(p)));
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
  enviar(res, r, { fecha, pais, enVivo: enVivo(lista), total: lista.length, competiciones });
});

// Ficha de un partido: datos + goles, tarjetas y cambios.
router.get('/partido/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const detalle = await obtener(`/api/match/${id}`, (d) => ttlPartido(d?.event));
  if (!detalle.datos?.event) throw new ErrorFutbol('Partido no encontrado', 404);
  const p = partido(detalle.datos.event);
  const ttl = ttlPartido(detalle.datos.event);
  let incidencias = [];
  if (p.estado !== 'notstarted') {
    const inc = await obtener(`/api/match/${id}/incidents`, ttl);
    incidencias = (inc.datos?.incidents ?? []).map(incidencia).filter((i) => i.tipo !== 'injuryTime');
  }
  enviar(res, detalle, { partido: p, incidencias });
});

// Estadísticas y alineaciones: solo cuando se abre su pestaña.
// Alineaciones antes del partido: cada 30 min, que se publican ~1 h antes del inicio.
router.get('/partido/:id/estadisticas', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const r = await obtener(`/api/match/${id}/statistics`, Number(req.query.vivo) ? 60 : 6 * 3600);
  enviar(res, r, { estadisticas: estadisticas(r.datos) });
});

router.get('/partido/:id/alineaciones', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const r = await obtener(`/api/match/${id}/lineups`, Number(req.query.vivo) ? 300 : 1800);
  enviar(res, r, {
    confirmadas: !!r.datos?.confirmed,
    local: alineacion(r.datos?.home),
    visitante: alineacion(r.datos?.away),
  });
});

// Dónde ver el partido en España: canales de TV. Los datos vienen de SofaScore (colaborativos),
// así que puede no haber nada para partidos pequeños. Dos consultas: canales del partido (6 h)
// y nombres de los canales de España (24 h, compartida por todos los partidos).
const idsCanales = (v) => (Array.isArray(v) ? v : []).map((c) => (typeof c === 'object' && c ? c.id : c)).filter((x) => x != null);
router.get('/partido/:id/tv', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Partido no encontrado', 404);
  const r = await obtener(`/api/tv/country/all/event/${id}`, 6 * 3600);
  const porPais = r.datos?.countryChannels ?? r.datos?.countries ?? {};
  const deEspana = porPais.ES ?? porPais.es ?? [];
  let canales = [];
  if (deEspana.length) {
    // A veces vienen ya con nombre; si no, se buscan en la lista de canales de España.
    const conNombre = deEspana.filter((c) => typeof c === 'object' && c?.name);
    if (conNombre.length) {
      canales = conNombre.map((c) => ({ id: c.id ?? null, nombre: c.name }));
    } else {
      const lista = await obtener('/api/tv/country/ES/channels', 24 * 3600).catch(() => null);
      const nombres = new Map((lista?.datos?.channels ?? []).map((c) => [c.id, c.name]));
      canales = idsCanales(deEspana).map((cid) => ({ id: cid, nombre: nombres.get(cid) })).filter((c) => c.nombre);
    }
  }
  // «LaLiga TV (Bar)» es la señal para bares, no para casa.
  enviar(res, r, { canales: canales.filter((c) => !/\(bar\)/i.test(c.nombre)) });
});

// Página de un equipo: últimos resultados y próximos partidos (2 consultas, 30 min de caché;
// si tiene un partido en juego, se refresca como un directo).
router.get('/equipo/:id', async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isInteger(id) || id <= 0) throw new ErrorFutbol('Equipo no encontrado', 404);
  const ttlEquipo = (d) => ((d?.events ?? []).some((e) => e.status?.type === 'inprogress') ? SEG.vivo : 1800);
  const [prox, ult] = await Promise.all([
    obtener(`/api/team/${id}/matches/next/0`, ttlEquipo),
    obtener(`/api/team/${id}/matches/previous/0`, ttlEquipo),
  ]);
  const proximos = (prox.datos?.events ?? []).map(partido).sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0)).slice(0, 6);
  const ultimos = (ult.datos?.events ?? []).map(partido).sort((a, b) => (b.inicio ?? 0) - (a.inicio ?? 0)).slice(0, 8);
  const cualquiera = [...ultimos, ...proximos][0];
  if (!cualquiera) throw new ErrorFutbol('No hay partidos de este equipo', 404);
  const datosEquipo = cualquiera.local.id === id ? cualquiera.local : cualquiera.visitante;
  // Racha: G/E/P de los últimos 5 terminados, del más reciente al más antiguo.
  const racha = ultimos.filter((p) => p.estado === 'finished').slice(0, 5).map((p) => {
    const propios = p.local.id === id ? p.golesLocal : p.golesVisitante;
    const ajenos = p.local.id === id ? p.golesVisitante : p.golesLocal;
    return propios > ajenos ? 'G' : propios < ajenos ? 'P' : 'E';
  });
  // Clasificación de su liga: la competición que más se repite en sus partidos (las copas no tienen tabla).
  // Una consulta más, compartida por todos los equipos de esa liga.
  let tabla = null;
  const eventos = [...(ult.datos?.events ?? []), ...(prox.datos?.events ?? [])].filter((e) => e.season?.id && e.tournament?.uniqueTournament?.id);
  const cuenta = new Map();
  for (const e of eventos) {
    const clave = `${e.tournament.uniqueTournament.id}/${e.season.id}`;
    cuenta.set(clave, (cuenta.get(clave) ?? 0) + 1);
  }
  const candidatas = [...cuenta.entries()].sort((a, b) => b[1] - a[1]).map(([c]) => c).slice(0, 2);
  for (const clave of candidatas) {
    const [ut, temporada] = clave.split('/');
    const st = await obtener(`/api/tournament/${ut}/season/${temporada}/standings/total`, 1800).catch(() => null);
    const grupo = (st?.datos?.standings ?? []).find((t) => (t.rows ?? []).some((r) => r.team?.id === id));
    if (grupo) {
      const ev = eventos.find((e) => `${e.tournament.uniqueTournament.id}/${e.season.id}` === clave);
      const competicion = ev.tournament.uniqueTournament.name;
      const nombreGrupo = (grupo.name || '').replace(/^.*Group\s+(\w+).*$/i, 'Grupo $1');
      tabla = {
        nombre: nombreGrupo && nombreGrupo !== competicion ? `${competicion} · ${nombreGrupo}` : competicion,
        filas: (grupo.rows ?? []).map(filaClasificacion),
      };
      break;
    }
  }
  enviar(res, prox, { equipo: datosEquipo, racha, ultimos, proximos, tabla });
});

// Clasificación de una competición (temporada actual).
router.get('/clasificacion/:comp', async (req, res) => {
  const comp = COMPETICIONES[req.params.comp];
  if (!comp) throw new ErrorFutbol('Competición no disponible', 404);
  const temporadas = await obtener(`/api/tournament/${comp.id}/seasons`, 24 * 3600);
  const temporada = temporadas.datos?.seasons?.[0];
  if (!temporada) throw new ErrorFutbol('No hay temporada disponible para esta competición', 404);
  const r = await obtener(`/api/tournament/${comp.id}/season/${temporada.id}/standings/total`, 600);
  const tablas = (r.datos?.standings ?? []).map((t) => ({
    nombre: t.name || comp.nombre,
    filas: (t.rows ?? []).map(filaClasificacion),
  }));
  enviar(res, r, { competicion: comp.nombre, temporada: temporada.year || temporada.name || '', tablas });
});

// Copas (eliminatorias): no tienen tabla, se ven por rondas.
const COPAS = {
  copa: { id: 329, nombre: 'Copa del Rey' },
};

// Nombre de la ronda en español (FootApi lo da en inglés: "Round of 16", "Quarterfinals"…).
function nombreRonda(r = {}) {
  const t = `${r.slug || ''} ${r.name || ''}`.toLowerCase();
  if (/semi/.test(t)) return 'Semifinales';
  if (/quarter/.test(t)) return 'Cuartos de final';
  if (/round-of-16|round of 16|1\/8/.test(t)) return 'Octavos de final';
  if (/round-of-32|round of 32|1\/16/.test(t)) return 'Dieciseisavos';
  if (/final/.test(t)) return 'Final';
  if (/preliminary|qualification/.test(t)) return 'Ronda previa';
  const n = (r.name || '').match(/(\d+)/)?.[1] ?? r.round;
  return n ? `${n}.ª ronda` : r.name || 'Ronda';
}

// Partidos de una copa por rondas (?ronda=N; por defecto, la ronda actual).
router.get('/copa/:comp', async (req, res) => {
  const comp = COPAS[req.params.comp];
  if (!comp) throw new ErrorFutbol('Competición no disponible', 404);
  const temporadas = await obtener(`/api/tournament/${comp.id}/seasons`, 24 * 3600);
  const temporada = temporadas.datos?.seasons?.[0];
  if (!temporada) throw new ErrorFutbol('No hay temporada disponible para esta competición', 404);

  const base = `/api/tournament/${comp.id}/season/${temporada.id}`;
  const rondasR = await obtener(`${base}/rounds`, 6 * 3600);
  const lista = rondasR.datos?.rounds ?? [];
  const rondas = lista.map((r, i) => ({ indice: i, numero: r.round, slug: r.slug || null, nombre: nombreRonda(r) }));
  if (!rondas.length) throw new ErrorFutbol('Todavía no hay rondas de esta competición', 404);

  const act = rondasR.datos?.currentRound;
  const actual = Math.max(0, rondas.findIndex((r) => r.numero === act?.round && (!act?.slug || r.slug === act.slug)));
  const pedida = Number(req.query.ronda);
  const ronda = Number.isInteger(pedida) && rondas[pedida] ? rondas[pedida] : rondas[actual];

  const ruta = ronda.slug ? `${base}/matches/round/${ronda.numero}/slug/${ronda.slug}` : `${base}/matches/round/${ronda.numero}`;
  // Ronda ya jugada: cambia poco. Ronda actual: se refresca más a menudo.
  const r = await obtener(ruta, ronda.indice < actual ? SEG.pasado : ttlLista);
  const partidos = (r.datos?.events ?? []).map(partido).sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0));
  enviar(res, r, {
    competicion: comp.nombre,
    temporada: temporada.year || temporada.name || '',
    rondas: rondas.map(({ indice, nombre }) => ({ indice, nombre })),
    actual,
    ronda: ronda.indice,
    enVivo: enVivo(partidos),
    partidos,
  });
});

router.get('/competiciones', (req, res) => {
  res.json(Object.entries(COMPETICIONES).map(([clave, c]) => ({ clave, nombre: c.nombre })));
});

router.get('/cupo', (req, res) => res.json(estadoCupo()));

module.exports = router;
module.exports.partido = partido;
module.exports.incidencia = incidencia;
module.exports.estadisticas = estadisticas;
