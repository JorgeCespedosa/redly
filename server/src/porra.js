// Rutas /api/porra/*: grupos de amigos que pronostican los resultados de una competición.
//
// Sin contraseñas: al crear un grupo o unirse, cada uno elige un apodo y recibe una clave secreta
// que su navegador guarda. El servidor solo guarda el hash de esa clave.
// Puntos: 3 por resultado exacto, 1 por acertar quién gana (o el empate).
const crypto = require('crypto');
const express = require('express');
const rateLimit = require('express-rate-limit');
const { COMPETICIONES, partidosDe, ErrorPorra } = require('./datos');
const { obtenerAlmacen } = require('./almacen');

const router = express.Router();
router.use(express.json({ limit: '4kb' }));

const limite = (windowMs, limit, error) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error },
});
router.use(limite(10 * 60_000, 600, 'Demasiadas peticiones seguidas. Espera un momento.'));
const limiteAltas = limite(60 * 60_000, 20, 'Has creado demasiados grupos o apodos seguidos. Prueba dentro de un rato.');

const MAX_MIEMBROS = 60;
const PUNTOS_EXACTO = 3;
const PUNTOS_SIGNO = 1;

// ---------- Utilidades ----------

const hash = (token) => crypto.createHash('sha256').update(token).digest('hex');
const ALFABETO = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sin 0/O ni 1/I
const nuevoCodigo = () => Array.from({ length: 6 }, () => ALFABETO[crypto.randomInt(ALFABETO.length)]).join('');
const normalizar = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

function texto(valor, campo, min, max) {
  const t = typeof valor === 'string' ? valor.replace(/\s+/g, ' ').trim() : '';
  if (t.length < min || t.length > max) throw new ErrorPorra(`${campo} debe tener entre ${min} y ${max} caracteres.`);
  if (/[<>]/.test(t)) throw new ErrorPorra(`${campo} no puede llevar los caracteres < ni >.`);
  return t;
}

function goles(valor) {
  const n = Number(valor);
  if (!Number.isInteger(n) || n < 0 || n > 20) throw new ErrorPorra('Los goles tienen que ser un número entre 0 y 20.');
  return n;
}

const signo = (a, b) => Math.sign(a - b);

/** Puntos de un pronóstico para un partido terminado (null si aún no cuenta). */
function puntos(p, pronostico) {
  if (!pronostico || p.estado !== 'terminado' || p.goles.local == null || p.goles.visitante == null) return null;
  if (pronostico.local === p.goles.local && pronostico.visitante === p.goles.visitante) return PUNTOS_EXACTO;
  if (signo(pronostico.local, pronostico.visitante) === signo(p.goles.local, p.goles.visitante)) return PUNTOS_SIGNO;
  return 0;
}

// Cerrado: ya ha empezado (o terminado, o se ha cancelado). Un aplazado sin jugar sigue abierto.
const bloqueado = (p, ahora = Date.now()) => (p.estado !== 'pendiente' && p.estado !== 'aplazado') || (p.inicio != null && p.inicio <= ahora);

async function grupoOError(codigo) {
  const g = typeof codigo === 'string' && /^[A-Z0-9]{6}$/.test(codigo.toUpperCase())
    ? await obtenerAlmacen().grupo(codigo.toUpperCase())
    : null;
  if (!g) throw new ErrorPorra('No existe ningún grupo con ese código.', 404);
  return g;
}

/** Miembro dueño de la clave de la petición (o null). */
async function miembroDe(req, grupo) {
  const token = (req.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const m = await obtenerAlmacen().miembroPorToken(hash(token));
  return m && m.grupo === grupo._id ? m : null;
}

async function alta(grupo, apodo) {
  const almacen = obtenerAlmacen();
  const miembros = await almacen.miembros(grupo._id);
  if (miembros.length >= MAX_MIEMBROS) throw new ErrorPorra(`El grupo ya tiene ${MAX_MIEMBROS} personas, que es el máximo.`, 409);
  const token = crypto.randomBytes(32).toString('hex');
  const m = {
    _id: crypto.randomUUID(),
    grupo: grupo._id,
    apodo,
    apodoNorm: normalizar(apodo),
    tokenHash: hash(token),
    creado: new Date(),
  };
  if (!(await almacen.crearMiembro(m))) throw new ErrorPorra('Ese apodo ya está cogido en este grupo. Elige otro.', 409);
  return { token, miembro: { id: m._id, apodo } };
}

const infoGrupo = (g) => ({
  codigo: g._id,
  nombre: g.nombre,
  competicion: { codigo: g.competicion, nombre: COMPETICIONES[g.competicion] },
});

// ---------- Rutas ----------

router.get('/competiciones', (req, res) => {
  res.json(Object.entries(COMPETICIONES).map(([codigo, nombre]) => ({ codigo, nombre })));
});

// Crear un grupo: { nombre, competicion, apodo } → { grupo, miembro, token }
router.post('/grupos', limiteAltas, async (req, res) => {
  const nombre = texto(req.body?.nombre, 'El nombre del grupo', 3, 40);
  const apodo = texto(req.body?.apodo, 'Tu apodo', 2, 20);
  const competicion = req.body?.competicion;
  if (!COMPETICIONES[competicion]) throw new ErrorPorra('Elige una competición de la lista.');

  const almacen = obtenerAlmacen();
  let grupo = null;
  for (let i = 0; i < 5 && !grupo; i++) {
    const g = { _id: nuevoCodigo(), nombre, competicion, creado: new Date() };
    if (await almacen.crearGrupo(g)) grupo = g;
  }
  if (!grupo) throw new ErrorPorra('No se ha podido crear el grupo. Vuelve a probar.', 500);
  const { token, miembro } = await alta(grupo, apodo);
  res.status(201).json({ grupo: infoGrupo(grupo), miembro, token });
});

// Datos públicos del grupo (para la pantalla de unirse).
router.get('/grupos/:codigo', async (req, res) => {
  const g = await grupoOError(req.params.codigo);
  const [miembros, yo] = await Promise.all([obtenerAlmacen().miembros(g._id), miembroDe(req, g)]);
  res.json({ grupo: infoGrupo(g), personas: miembros.length, yo: yo ? { id: yo._id, apodo: yo.apodo } : null });
});

// Unirse: { apodo } → { grupo, miembro, token }
router.post('/grupos/:codigo/unirse', limiteAltas, async (req, res) => {
  const g = await grupoOError(req.params.codigo);
  const apodo = texto(req.body?.apodo, 'Tu apodo', 2, 20);
  const { token, miembro } = await alta(g, apodo);
  res.status(201).json({ grupo: infoGrupo(g), miembro, token });
});

// Solo para miembros a partir de aquí.
async function soloMiembros(req) {
  const g = await grupoOError(req.params.codigo);
  const yo = await miembroDe(req, g);
  if (!yo) throw new ErrorPorra('Tienes que unirte al grupo para ver esto.', 401);
  return { g, yo };
}

function rondasDe(partidos) {
  const rondas = new Map();
  for (const p of [...partidos].sort((a, b) => (a.inicio ?? Infinity) - (b.inicio ?? Infinity))) {
    if (!rondas.has(p.ronda)) rondas.set(p.ronda, { clave: p.ronda, nombre: p.nombreRonda, partidos: [] });
    rondas.get(p.ronda).partidos.push(p);
  }
  return [...rondas.values()];
}

// La ronda «actual»: la del próximo partido por jugar o en juego; si no queda ninguno, la última.
function rondaActual(rondas) {
  const viva = rondas.find((r) => r.partidos.some((p) => p.estado === 'pendiente' || p.estado === 'jugando'));
  return viva ?? rondas[rondas.length - 1];
}

// Partidos de una ronda con mi pronóstico y, de los que ya han empezado, los de todos.
router.get('/grupos/:codigo/ronda', async (req, res) => {
  const { g, yo } = await soloMiembros(req);
  const [{ hora, partidos }, miembros, pronosticos] = await Promise.all([
    partidosDe(g.competicion),
    obtenerAlmacen().miembros(g._id),
    obtenerAlmacen().pronosticos(g._id),
  ]);
  const rondas = rondasDe(partidos);
  if (!rondas.length) throw new ErrorPorra('Todavía no hay partidos de esta competición.', 404);
  const ronda = rondas.find((r) => r.clave === req.query.r) ?? rondaActual(rondas);

  const apodos = new Map(miembros.map((m) => [m._id, m.apodo]));
  const porPartido = new Map();
  for (const p of pronosticos) {
    if (!porPartido.has(p.partido)) porPartido.set(p.partido, []);
    porPartido.get(p.partido).push(p);
  }
  const ahora = Date.now();
  const lista = ronda.partidos.map((p) => {
    const todos = porPartido.get(p.id) ?? [];
    const mio = todos.find((x) => x.miembro === yo._id) ?? null;
    const cerrado = bloqueado(p, ahora);
    return {
      ...p,
      bloqueado: cerrado,
      mio: mio ? { local: mio.local, visitante: mio.visitante, puntos: puntos(p, mio) } : null,
      // Los pronósticos de los demás solo se ven cuando el partido ha empezado (que nadie copie).
      otros: cerrado
        ? todos.filter((x) => x.miembro !== yo._id && apodos.has(x.miembro)).map((x) => ({
          apodo: apodos.get(x.miembro), local: x.local, visitante: x.visitante, puntos: puntos(p, x),
        })).sort((a, b) => a.apodo.localeCompare(b.apodo, 'es'))
        : [],
      pronosticados: todos.length,
    };
  });

  res.json({
    rondas: rondas.map((r) => ({ clave: r.clave, nombre: r.nombre })),
    ronda: ronda.clave,
    actual: rondaActual(rondas).clave,
    personas: miembros.length,
    partidos: lista,
    actualizado: new Date(hora).toISOString(),
  });
});

// Guardar un pronóstico: { partido, local, visitante }
router.put('/grupos/:codigo/pronosticos', async (req, res) => {
  const { g, yo } = await soloMiembros(req);
  const id = Number(req.body?.partido);
  const local = goles(req.body?.local);
  const visitante = goles(req.body?.visitante);
  const { partidos } = await partidosDe(g.competicion);
  const p = partidos.find((x) => x.id === id);
  if (!p) throw new ErrorPorra('Ese partido no es de la competición del grupo.', 404);
  if (bloqueado(p)) throw new ErrorPorra('Este partido ya ha empezado: no se puede cambiar el pronóstico.', 409);
  await obtenerAlmacen().guardarPronostico({ grupo: g._id, miembro: yo._id, partido: id, local, visitante, hora: new Date() });
  res.json({ ok: true, partido: id, local, visitante });
});

// Clasificación del grupo.
router.get('/grupos/:codigo/clasificacion', async (req, res) => {
  const { g, yo } = await soloMiembros(req);
  const [{ partidos }, miembros, pronosticos] = await Promise.all([
    partidosDe(g.competicion),
    obtenerAlmacen().miembros(g._id),
    obtenerAlmacen().pronosticos(g._id),
  ]);
  const porId = new Map(partidos.map((p) => [p.id, p]));
  const filas = new Map(miembros.map((m) => [m._id, { id: m._id, apodo: m.apodo, puntos: 0, exactos: 0, signos: 0, jugados: 0 }]));
  for (const x of pronosticos) {
    const f = filas.get(x.miembro);
    const pts = puntos(porId.get(x.partido) ?? {}, x);
    if (!f || pts == null) continue;
    f.jugados++;
    f.puntos += pts;
    if (pts === PUNTOS_EXACTO) f.exactos++;
    else if (pts === PUNTOS_SIGNO) f.signos++;
  }
  const lista = [...filas.values()].sort((a, b) => b.puntos - a.puntos || b.exactos - a.exactos || a.apodo.localeCompare(b.apodo, 'es'));
  let posicion = 0;
  const conPosicion = lista.map((f, i) => {
    const anterior = lista[i - 1];
    if (!anterior || anterior.puntos !== f.puntos || anterior.exactos !== f.exactos) posicion = i + 1;
    return { ...f, posicion, yo: f.id === yo._id };
  });
  res.json({ grupo: infoGrupo(g), filas: conPosicion, reglas: { exacto: PUNTOS_EXACTO, signo: PUNTOS_SIGNO } });
});

module.exports = router;
module.exports.puntos = puntos;
module.exports.bloqueado = bloqueado;
