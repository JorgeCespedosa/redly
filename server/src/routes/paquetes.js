const express = require('express');
const rateLimit = require('express-rate-limit');

// Buscador PÚBLICO de paquetes de cualquier agencia, con la API Track.Global de RapidAPI.
// https://rapidapi.com/trackglobal/api/track-global  ·  GET /search?track=NÚMERO
// La clave (RAPIDAPI_KEY) solo vive en el servidor: el navegador nunca la ve.
const router = express.Router();

const HOST = process.env.TRACKGLOBAL_HOST || 'track-global.p.rapidapi.com';
const BASE = process.env.TRACKGLOBAL_URL || `https://${HOST}`; // TRACKGLOBAL_URL solo para pruebas en local
const ESPERA_MAX = 30_000; // la API tarda ~12 s de media
const CACHE_MS = 15 * 60_000; // un mismo número no se vuelve a consultar en 15 minutos
const MAX_AL_DIA = Number(process.env.PAQUETES_MAX_AL_DIA) || 10; // plan gratuito: unos 10 envíos al día

const cache = new Map(); // número -> { hora, datos }
let cupo = { dia: '', usadas: 0 };

// Por persona: como mucho 6 búsquedas cada 10 minutos.
router.use(rateLimit({
  windowMs: 10 * 60_000,
  limit: 6,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Has hecho muchas búsquedas seguidas. Espera unos minutos y vuelve a probar.' },
}));

const limpiar = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/[,\s]+$/, '').trim();

// Pasa la respuesta de Track.Global a un formato propio y estable para la web.
function normalizar(numero, cuerpo) {
  const d = cuerpo?.data ?? {};
  const eventos = (d.result?.events ?? []).map((e) => ({
    fecha: e.date ?? null,
    descripcion: limpiar(e.action),
    lugar: limpiar(e.location?.city) || limpiar(e.location?.country),
    agencia: e.service ?? null,
  }));
  const agencias = Object.values(d.result?.found_in_services ?? d.checkedServices ?? {}).map((s) => s.name).filter(Boolean);
  const ultimo = eventos[0]?.descripcion ?? '';
  let estado = 'sin_datos';
  if (eventos.length) {
    estado = /deliver|entregad|livr|zugestellt/i.test(ultimo) && !/out for|en reparto|in progress/i.test(ultimo)
      ? 'entregado' : 'en_transito';
  }
  return {
    numero,
    encontrado: eventos.length > 0,
    estado,
    agencias,
    origen: limpiar(d.fromLocation) || null,
    destino: limpiar(d.toLocation) || null,
    dias: d.days ? Number(d.days) || null : null,
    eventos,
    consultadoEn: new Date().toISOString(),
  };
}

router.get('/:numero', async (req, res) => {
  const numero = String(req.params.numero || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z0-9-]{6,40}$/.test(numero)) {
    return res.status(400).json({ error: 'Escribe el número de seguimiento tal como aparece en el envío (solo letras y números).' });
  }
  const clave = process.env.RAPIDAPI_KEY;
  if (!clave) {
    return res.status(503).json({ error: 'El buscador de paquetes todavía no está activado.' });
  }

  const guardado = cache.get(numero);
  if (guardado && Date.now() - guardado.hora < CACHE_MS) return res.json({ ...guardado.datos, deCache: true });

  // Tope diario para no pasarse del plan de RapidAPI.
  const hoy = new Date().toISOString().slice(0, 10);
  if (cupo.dia !== hoy) cupo = { dia: hoy, usadas: 0 };
  if (cupo.usadas >= MAX_AL_DIA) {
    return res.status(429).json({ error: 'Hoy ya se han hecho todas las búsquedas disponibles. Vuelve a probar mañana.' });
  }
  cupo.usadas++;

  const cabeceras = { 'X-RapidAPI-Key': clave, 'X-RapidAPI-Host': HOST };
  if (process.env.TRACKGLOBAL_BEARER) cabeceras.Authorization = `Bearer ${process.env.TRACKGLOBAL_BEARER}`;
  try {
    const r = await fetch(`${BASE}/search?track=${encodeURIComponent(numero)}`, {
      headers: cabeceras,
      signal: AbortSignal.timeout(ESPERA_MAX),
    });
    const cuerpo = await r.json().catch(() => null);
    if (!r.ok) {
      console.error('Track.Global', r.status, JSON.stringify(cuerpo)?.slice(0, 300));
      if (r.status === 429) return res.status(429).json({ error: 'Se ha agotado el cupo de búsquedas de la API. Vuelve a probar más tarde.' });
      if (r.status === 401 || r.status === 403) return res.status(503).json({ error: 'El buscador no está bien configurado (clave de la API).' });
      return res.status(502).json({ error: 'La agencia no ha respondido. Vuelve a probar en un momento.' });
    }
    const datos = normalizar(numero, cuerpo);
    cache.set(numero, { hora: Date.now(), datos });
    res.json(datos);
  } catch (err) {
    console.error('Track.Global', err.name, err.message);
    const tiempo = err.name === 'TimeoutError' || err.name === 'AbortError';
    res.status(504).json({ error: tiempo
      ? 'La consulta está tardando demasiado. Vuelve a probar en un momento.'
      : 'No se ha podido consultar el paquete. Vuelve a probar en un momento.' });
  }
});

module.exports = router;
module.exports.normalizar = normalizar;
