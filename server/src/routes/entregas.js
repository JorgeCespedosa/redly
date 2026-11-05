const express = require('express');
const mongoose = require('mongoose');
const Entrega = require('../models/entrega');
const { Pedido } = require('../models/pedido');
const { apunte } = require('./pedidos');
const { diaDe, esDia, ErrorUsuario } = require('../util');

const router = express.Router();
const ABIERTOS = ['pendiente', 'preparado'];
const CAMPOS_PEDIDO = 'codigo numero destinatario cajas estado entregadoAgenciaEn seguimiento';

async function buscarEntrega(req, conFoto = false) {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ErrorUsuario('Hoja no encontrada', 404);
  const consulta = Entrega.findOne({ _id: req.params.id, empresaId: req.usuario.empresaId });
  if (conFoto) consulta.select('+foto');
  const e = await consulta;
  if (!e) throw new ErrorUsuario('Hoja no encontrada', 404);
  return e;
}

// Pedidos que aún no se han entregado (para elegir cuáles van en la hoja).
router.get('/candidatos', async (req, res) => {
  const pedidos = await Pedido.find({ empresaId: req.usuario.empresaId, estado: { $in: ABIERTOS } })
    .select(CAMPOS_PEDIDO).sort({ numero: 1 });
  res.json(pedidos);
});

// Hojas generadas (sin foto, para que la lista cargue rápido).
router.get('/', async (req, res) => {
  const filtro = { empresaId: req.usuario.empresaId };
  if (esDia(req.query.desde)) filtro.dia = { $gte: req.query.desde };
  const entregas = await Entrega.find(filtro).select('-pedidoIds').sort({ generadaEn: -1 }).limit(60);
  res.json(entregas);
});

// Genera la hoja y marca esos pedidos como "entregado a agencia" con la hora.
router.post('/', async (req, res) => {
  const empresaId = req.usuario.empresaId;
  const ids = (Array.isArray(req.body?.pedidoIds) ? req.body.pedidoIds : []).filter(mongoose.isValidObjectId);
  if (!ids.length) throw new ErrorUsuario('Marca al menos un pedido');

  const pedidos = await Pedido.find({ _id: { $in: ids }, empresaId, estado: { $in: ABIERTOS } });
  if (pedidos.length !== ids.length) {
    throw new ErrorUsuario('Algún pedido ya se ha entregado o ha cambiado. Recarga la página y vuelve a probar.', 409);
  }

  const ahora = new Date();
  const cajas = pedidos.reduce((s, p) => s + p.cajas.length, 0);
  const kg = Math.round(pedidos.reduce((s, p) => s + p.totalKg, 0) * 100) / 100;
  const entrega = await Entrega.create({
    empresaId, dia: diaDe(ahora), generadaEn: ahora,
    generadaPor: req.usuario.id, generadaPorNombre: req.usuario.nombre,
    pedidoIds: pedidos.map((p) => p._id),
    totales: { pedidos: pedidos.length, cajas, kg },
  });

  // El filtro por estado evita marcar dos veces un pedido si dos personas generan la hoja a la vez.
  await Pedido.updateMany(
    { _id: { $in: entrega.pedidoIds }, estado: { $in: ABIERTOS } },
    {
      $set: { estado: 'entregado_agencia', entregadoAgenciaEn: ahora, entregaId: entrega._id },
      $push: { historial: { ...apunte(req, 'entregado_agencia', 'Hoja de entrega'), fecha: ahora } },
    },
  );
  res.status(201).json(entrega);
});

// Hoja con sus pedidos, para verla o reimprimirla.
router.get('/:id', async (req, res) => {
  const entrega = await buscarEntrega(req);
  const pedidos = await Pedido.find({ _id: { $in: entrega.pedidoIds }, empresaId: req.usuario.empresaId })
    .select(CAMPOS_PEDIDO).sort({ numero: 1 });
  res.json({ ...entrega.toJSON(), pedidos });
});

// Comprobación de la carga: se escanea cada caja al subirla al camión.
// Responde si la caja pertenece a esta hoja y cuántas van leídas.
router.post('/:id/escaneos', async (req, res) => {
  const codigo = String(req.body?.codigo || '').trim().toUpperCase();
  // 261105-K7Q4-1 (o P0001-1 de los primeros pedidos)
  if (!/^[A-Z0-9-]{4,20}-\d{1,2}$/.test(codigo)) {
    return res.json({ enHoja: false, codigo, mensaje: 'Ese código no es de una caja nuestra' });
  }
  const entrega = await buscarEntrega(req);
  const enHoja = await Pedido.exists({
    _id: { $in: entrega.pedidoIds }, empresaId: req.usuario.empresaId, 'cajas.codigo': codigo,
  });
  if (!enHoja) {
    const otro = await Pedido.findOne({ empresaId: req.usuario.empresaId, 'cajas.codigo': codigo }).select('codigo estado');
    return res.json({
      enHoja: false,
      codigo,
      mensaje: otro
        ? `Esta caja es del pedido ${otro.codigo} y NO está en esta hoja`
        : 'Esta caja no existe',
    });
  }
  // Solo se apunta la primera vez que se lee.
  await Entrega.updateOne(
    { _id: entrega._id, 'cajasEscaneadas.codigo': { $ne: codigo } },
    { $push: { cajasEscaneadas: { codigo, fecha: new Date(), usuarioNombre: req.usuario.nombre } } },
  );
  const actualizada = await Entrega.findById(entrega._id).select('cajasEscaneadas');
  res.json({ enHoja: true, codigo, cajasEscaneadas: actualizada.cajasEscaneadas });
});

// Foto de la recogida. El móvil la reduce antes de subirla (unos 200 KB).
router.put('/:id/foto',
  express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '6mb' }),
  async (req, res) => {
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new ErrorUsuario('No ha llegado ninguna foto');
    const entrega = await buscarEntrega(req);
    entrega.foto = { data: req.body, mime: req.get('content-type'), bytes: req.body.length, subidaEn: new Date() };
    entrega.tieneFoto = true;
    await entrega.save();
    res.json({ ok: true, subidaEn: entrega.foto.subidaEn });
  });

router.get('/:id/foto', async (req, res) => {
  const entrega = await buscarEntrega(req, true);
  if (!entrega.foto?.data) throw new ErrorUsuario('Esta hoja no tiene foto', 404);
  res.set('Content-Type', entrega.foto.mime);
  res.set('Cache-Control', 'private, max-age=86400');
  res.send(entrega.foto.data);
});

module.exports = router;
