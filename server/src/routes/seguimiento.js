const express = require('express');
const rateLimit = require('express-rate-limit');
const { Pedido, VISIBLES } = require('../models/pedido');

// Seguimiento PÚBLICO (sin login): quien recibe una caja escanea su código y ve en qué estado está.
// Nunca devuelve datos personales (nombre, dirección, teléfono, contenido ni observaciones).
const router = express.Router();

// Límite para que no se puedan ir probando códigos al azar.
router.use(rateLimit({
  windowMs: 60 * 1000,
  limit: 30,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiadas consultas seguidas. Espera un minuto.' },
}));

router.get('/:codigo', async (req, res) => {
  const codigo = String(req.params.codigo || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{4,24}$/.test(codigo)) {
    return res.status(404).json({ error: 'Ese código no es de una caja de Redly' });
  }
  // Vale el código de una caja (261105-K7Q4-1) o el del pedido (261105-K7Q4).
  const pedido = await Pedido.findOne({ ...VISIBLES, $or: [{ 'cajas.codigo': codigo }, { codigo }] })
    .select('codigo dia estado cajas.codigo cajas.n entregadoAgenciaEn historial.estado historial.fecha');
  if (!pedido) return res.status(404).json({ error: 'No encontramos ninguna caja con ese código' });

  const caja = pedido.cajas.find((c) => c.codigo === codigo);
  const entregado = [...pedido.historial].reverse().find((h) => h.estado === 'entregado_cliente');
  res.set('Cache-Control', 'no-store');
  res.json({
    codigo,
    pedido: pedido.codigo,
    caja: caja ? { n: caja.n, de: pedido.cajas.length } : null,
    cajas: pedido.cajas.length,
    estado: pedido.estado,
    dia: pedido.dia,
    enviadoEn: pedido.entregadoAgenciaEn ?? null,
    entregadoEn: pedido.estado === 'entregado_cliente' ? entregado?.fecha ?? null : null,
  });
});

module.exports = router;
