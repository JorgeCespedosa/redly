// Cliente de FootApi (RapidAPI) con caché en memoria y control del cupo diario.
// https://rapidapi.com/fluis.lacasse/api/footapi7
//
// Cada respuesta se guarda un tiempo (ttl). Mientras está guardada, las visitas no gastan cupo.
// Cuanto más cupo se ha gastado hoy, más se alarga ese tiempo. Si el cupo se acaba, se sirven
// los últimos datos guardados (aunque estén algo viejos) antes que dejar la web vacía.
const config = require('./config');

const cache = new Map(); // ruta -> { hora, datos }
const enCurso = new Map(); // ruta -> promesa (evita pedir lo mismo dos veces a la vez)
let cupo = { dia: '', usadas: 0 };
// Si RapidAPI dice que no queda cupo, se deja de preguntar un rato (no el día entero):
// así, si se cambia de plan o se renueva, la web se recupera sola sin redesplegar.
const ESPERA_SIN_CUPO = 10 * 60_000;
let sinCupoHasta = 0;

class ErrorFutbol extends Error {
  constructor(mensaje, estado = 502) {
    super(mensaje);
    this.estado = estado;
  }
}

// El cupo diario de RapidAPI se reinicia en hora universal (UTC), no en la de España.
function hoyUTC() {
  return new Date().toISOString().slice(0, 10);
}

function usadasHoy() {
  if (cupo.dia !== hoyUTC()) cupo = { dia: hoyUTC(), usadas: 0 };
  return cupo.usadas;
}

// Alarga la caché cuando queda poco cupo.
function factorAhorro() {
  const parte = usadasHoy() / config.maxConsultasDia;
  if (parte > 0.8) return 6;
  if (parte > 0.5) return 3;
  if (parte > 0.25) return 1.5;
  return 1;
}

async function pedir(ruta) {
  if (!config.rapidapiKey) throw new ErrorFutbol('Los datos de fútbol todavía no están activados.', 503);
  if (usadasHoy() >= config.maxConsultasDia || Date.now() < sinCupoHasta) throw new ErrorFutbol('cupo', 429);
  cupo.usadas++;
  const base = config.footapiUrl || `https://${config.footapiHost}`;
  let r;
  try {
    r = await fetch(`${base}${ruta}`, {
      headers: { 'X-RapidAPI-Key': config.rapidapiKey, 'X-RapidAPI-Host': config.footapiHost },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (err) {
    console.error('FootApi', ruta, err.name, err.message);
    throw new ErrorFutbol('No se ha podido conectar con el proveedor de datos. Vuelve a probar en un momento.', 504);
  }
  if (r.status === 204 || r.status === 404) return null; // la ruta existe pero aún no hay datos
  if (!r.ok) {
    const texto = await r.text().catch(() => '');
    console.error('FootApi', ruta, r.status, texto.slice(0, 200));
    if (r.status === 429) {
      sinCupoHasta = Date.now() + ESPERA_SIN_CUPO; // el proveedor dice que no hay más: no insistir en un rato
      throw new ErrorFutbol('cupo', 429);
    }
    if (r.status === 401 || r.status === 403) throw new ErrorFutbol('La clave de los datos de fútbol no es válida.', 503);
    throw new ErrorFutbol('El proveedor de datos no responde. Vuelve a probar en un momento.', 502);
  }
  return r.json();
}

/**
 * Devuelve { datos, hora, viejo } para una ruta de FootApi.
 * ttl: segundos que vale la respuesta (se alarga si queda poco cupo). Puede ser una función que
 * recibe los datos guardados y decide: así un partido en juego se refresca más que uno terminado.
 */
async function obtener(ruta, ttl) {
  const guardado = cache.get(ruta);
  if (guardado) {
    const segundos = typeof ttl === 'function' ? ttl(guardado.datos) : ttl;
    if (Date.now() - guardado.hora < segundos * 1000 * factorAhorro()) return { ...guardado, viejo: false };
  }

  if (!enCurso.has(ruta)) {
    enCurso.set(ruta, pedir(ruta).finally(() => enCurso.delete(ruta)));
  }
  try {
    const datos = await enCurso.get(ruta);
    const nuevo = { datos, hora: Date.now() };
    cache.set(ruta, nuevo);
    if (cache.size > 2000) cache.delete(cache.keys().next().value); // no crecer sin límite
    return { ...nuevo, viejo: false };
  } catch (err) {
    // Mejor datos de hace un rato que una página vacía.
    if (guardado) return { ...guardado, viejo: true };
    if (err.estado === 429) {
      throw new ErrorFutbol('Ahora mismo no hay datos disponibles. Vuelve a probar en unos minutos.', 429);
    }
    throw err;
  }
}

function estadoCupo() {
  return { usadas: usadasHoy(), maximo: config.maxConsultasDia, enCache: cache.size, sinCupoHasta: sinCupoHasta > Date.now() ? new Date(sinCupoHasta).toISOString() : null };
}

module.exports = { obtener, estadoCupo, ErrorFutbol };
