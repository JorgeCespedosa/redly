const express = require('express');
const Cliente = require('../models/cliente');
const { normalizar, escaparRegex } = require('../util');

const router = express.Router();

// Sugerencias para autocompletar: busca por nombre (sin tildes) o por teléfono.
router.get('/', async (req, res) => {
  const q = normalizar(req.query.q || '');
  if (q.length < 2) return res.json([]);
  const re = new RegExp(escaparRegex(q));
  const soloCifras = q.replace(/\D/g, '');
  const filtro = { empresaId: req.usuario.empresaId, $or: [{ nombreBusqueda: re }] };
  if (soloCifras.length >= 3) filtro.$or.push({ telefono: new RegExp(escaparRegex(soloCifras)) });
  const clientes = await Cliente.find(filtro)
    .select('nombre telefono email direccion cp localidad provincia')
    .sort({ ultimoPedidoEn: -1 })
    .limit(8)
    .lean();
  res.json(clientes);
});

module.exports = router;
