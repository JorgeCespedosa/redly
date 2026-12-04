// Escudos de los equipos: /api/escudo/:id (id de equipo de FootApi, que es el mismo que el de SofaScore).
// Las imágenes salen del servidor de imágenes de SofaScore, no de FootApi, así que no gastan cupo.
// Se guardan en memoria y el navegador las guarda una semana: cada escudo se pide muy pocas veces.
// Si algo falla se responde 404 y la web dibuja su escudo de colores.
const express = require('express');

const router = express.Router();
const ORIGEN = 'https://img.sofascore.com/api/v1/team';
const MAX_EN_MEMORIA = 1500; // ~8 kB cada uno: unos 12 MB como mucho
const UN_DIA = 24 * 3600_000;

const cache = new Map(); // id -> { hora, tipo, datos } (datos null = no hay escudo)
const enCurso = new Map();

async function pedir(id) {
  try {
    const r = await fetch(`${ORIGEN}/${id}/image`, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Redly/1.0)', Accept: 'image/png,image/*' },
      signal: AbortSignal.timeout(8_000),
    });
    const tipo = r.headers.get('content-type') || '';
    if (!r.ok || !tipo.startsWith('image/')) return { hora: Date.now(), tipo: null, datos: null };
    return { hora: Date.now(), tipo, datos: Buffer.from(await r.arrayBuffer()) };
  } catch {
    return null; // fallo de red: no se guarda, se volverá a probar
  }
}

router.get('/:id', async (req, res) => {
  const id = req.params.id;
  if (!/^\d{1,9}$/.test(id)) return res.status(404).end();

  let e = cache.get(id);
  const caducado = e && Date.now() - e.hora > (e.datos ? 7 * UN_DIA : UN_DIA);
  if (!e || caducado) {
    if (!enCurso.has(id)) enCurso.set(id, pedir(id).finally(() => enCurso.delete(id)));
    const nuevo = await enCurso.get(id);
    if (nuevo) {
      e = nuevo;
      cache.delete(id);
      cache.set(id, e);
      if (cache.size > MAX_EN_MEMORIA) cache.delete(cache.keys().next().value);
    }
  }

  if (!e?.datos) {
    res.set('Cache-Control', 'public, max-age=3600');
    return res.status(404).end();
  }
  res.set({ 'Content-Type': e.tipo, 'Cache-Control': 'public, max-age=604800, stale-while-revalidate=86400' });
  res.send(e.datos);
});

module.exports = router;
