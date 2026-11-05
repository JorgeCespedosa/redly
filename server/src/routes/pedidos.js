const express = require('express');
const mongoose = require('mongoose');
const { Pedido, AGENCIAS, ESTADOS, TIPOS_INCIDENCIA } = require('../models/pedido');
const Cliente = require('../models/cliente');
const { siguienteNumero } = require('../models/contador');
const { diaDe, normalizar, escaparRegex, esDia, ErrorUsuario } = require('../util');

const router = express.Router();
const ABIERTOS = ['pendiente', 'preparado'];

const texto = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const idValido = (id) => mongoose.isValidObjectId(id);

// Acepta "7,5", "7.5" o 7.5
function leerPeso(v) {
  const n = Number(String(v ?? '').replace(',', '.').trim());
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : NaN;
}

// Valida y limpia lo que llega del formulario. Los mensajes se muestran tal cual.
function leerDatosPedido(body) {
  const d = body?.destinatario || {};
  const destinatario = {
    nombre: texto(d.nombre),
    telefono: texto(d.telefono, 30),
    email: texto(d.email, 120).toLowerCase(),
    direccion: texto(d.direccion, 300),
    cp: texto(d.cp, 5),
    localidad: texto(d.localidad, 100),
    provincia: texto(d.provincia, 100),
  };
  if (!destinatario.nombre) throw new ErrorUsuario('Falta el nombre del cliente');
  if (!destinatario.telefono) throw new ErrorUsuario('Falta el teléfono');
  if (!destinatario.direccion) throw new ErrorUsuario('Falta la dirección');
  if (!/^\d{5}$/.test(destinatario.cp)) throw new ErrorUsuario('El código postal debe tener 5 cifras');
  const prov = Number(destinatario.cp.slice(0, 2));
  if (prov < 1 || prov > 52) throw new ErrorUsuario('El código postal no existe en España');
  if (!destinatario.localidad) throw new ErrorUsuario('Falta la localidad');
  if (!destinatario.provincia) throw new ErrorUsuario('Falta la provincia');
  if (destinatario.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(destinatario.email)) {
    throw new ErrorUsuario('El email no parece correcto');
  }

  const agencia = texto(body?.agencia, 10).toUpperCase();
  if (!AGENCIAS.includes(agencia)) throw new ErrorUsuario('Elige la agencia');

  const pesos = Array.isArray(body?.pesos) ? body.pesos.map(leerPeso) : [];
  if (pesos.length < 1 || pesos.length > 50) throw new ErrorUsuario('El número de cajas debe estar entre 1 y 50');
  pesos.forEach((p, i) => {
    if (!(p > 0 && p <= 200)) throw new ErrorUsuario(`Revisa el peso de la caja ${i + 1}`);
  });

  return {
    destinatario,
    agencia,
    pesos,
    contenido: texto(body?.contenido, 2000),
    observaciones: texto(body?.observaciones, 2000),
  };
}

const cajasDe = (numero, pesos) => pesos.map((pesoKg, i) => ({
  n: i + 1, pesoKg, codigo: `P${String(numero).padStart(4, '0')}-${i + 1}`,
}));

// Guarda o actualiza el cliente habitual con los últimos datos usados.
async function guardarCliente(empresaId, clienteId, destinatario) {
  const datos = { ...destinatario, nombreBusqueda: normalizar(destinatario.nombre), ultimoPedidoEn: new Date() };
  let cliente = null;
  if (clienteId && idValido(clienteId)) cliente = await Cliente.findOne({ _id: clienteId, empresaId });
  if (!cliente) cliente = await Cliente.findOne({ empresaId, nombreBusqueda: datos.nombreBusqueda, telefono: datos.telefono });
  if (cliente) {
    Object.assign(cliente, datos);
    await cliente.save();
    return cliente._id;
  }
  const nuevo = await Cliente.create({ empresaId, ...datos });
  return nuevo._id;
}

async function buscarPedido(req) {
  if (!idValido(req.params.id)) throw new ErrorUsuario('Pedido no encontrado', 404);
  const p = await Pedido.findOne({ _id: req.params.id, empresaId: req.usuario.empresaId });
  if (!p) throw new ErrorUsuario('Pedido no encontrado', 404);
  return p;
}

const apunte = (req, estado, nota) => ({
  estado, fecha: new Date(), usuarioId: req.usuario.id, usuarioNombre: req.usuario.nombre, nota,
});

// Lista con filtros: desde, hasta (AAAA-MM-DD), agencia, estado (uno, varios separados por comas
// o "abiertos"), q (nombre, localidad o número) e ids (para imprimir etiquetas de varios).
router.get('/', async (req, res) => {
  const { desde, hasta, agencia, estado, q, ids } = req.query;
  const filtro = { empresaId: req.usuario.empresaId };
  if (ids) {
    filtro._id = { $in: String(ids).split(',').filter(idValido).slice(0, 300) };
  } else {
    if (esDia(desde) || esDia(hasta)) {
      filtro.dia = {};
      if (esDia(desde)) filtro.dia.$gte = desde;
      if (esDia(hasta)) filtro.dia.$lte = hasta;
    }
    if (AGENCIAS.includes(agencia)) filtro.agencia = agencia;
    if (estado === 'abiertos') filtro.estado = { $in: ABIERTOS };
    else if (estado) {
      const lista = String(estado).split(',').filter((e) => ESTADOS.includes(e));
      if (lista.length) filtro.estado = { $in: lista };
    }
    if (q && String(q).trim()) {
      const limpio = String(q).trim();
      const num = Number(limpio.replace(/\D/g, ''));
      const re = new RegExp(escaparRegex(limpio), 'i');
      filtro.$or = [{ 'destinatario.nombre': re }, { 'destinatario.localidad': re }];
      if (num) filtro.$or.push({ numero: num });
    }
  }
  const pedidos = await Pedido.find(filtro).select('-historial').sort({ numero: ids ? 1 : -1 }).limit(500);
  res.json(pedidos);
});

router.get('/:id', async (req, res) => {
  res.json(await buscarPedido(req));
});

router.post('/', async (req, res) => {
  const datos = leerDatosPedido(req.body);
  const empresaId = req.usuario.empresaId;
  const clienteId = await guardarCliente(empresaId, req.body?.clienteId, datos.destinatario);
  const numero = await siguienteNumero(`pedido:${empresaId}`);
  const pedido = await Pedido.create({
    empresaId,
    numero,
    codigo: `P-${String(numero).padStart(4, '0')}`,
    dia: diaDe(),
    clienteId,
    destinatario: datos.destinatario,
    agencia: datos.agencia,
    cajas: cajasDe(numero, datos.pesos),
    contenido: datos.contenido,
    observaciones: datos.observaciones,
    estado: 'pendiente',
    historial: [apunte(req, 'pendiente', 'Alta del pedido')],
    creadoPor: req.usuario.id,
  });
  res.status(201).json(pedido);
});

router.put('/:id', async (req, res) => {
  const pedido = await buscarPedido(req);
  if (!ABIERTOS.includes(pedido.estado)) {
    // Una vez entregado a la agencia no se tocan cajas, pesos ni dirección: son la prueba para reclamar.
    pedido.observaciones = texto(req.body?.observaciones, 2000);
    await pedido.save();
    return res.json(pedido);
  }
  const datos = leerDatosPedido(req.body);
  pedido.destinatario = datos.destinatario;
  pedido.agencia = datos.agencia;
  pedido.cajas = cajasDe(pedido.numero, datos.pesos);
  pedido.contenido = datos.contenido;
  pedido.observaciones = datos.observaciones;
  pedido.clienteId = await guardarCliente(req.usuario.empresaId, req.body?.clienteId || pedido.clienteId, datos.destinatario);
  pedido.historial.push(apunte(req, pedido.estado, 'Pedido modificado'));
  await pedido.save();
  res.json(pedido);
});

// Cambio de estado con un toque.
router.patch('/:id/estado', async (req, res) => {
  const pedido = await buscarPedido(req);
  const estado = req.body?.estado;
  if (!ESTADOS.includes(estado)) throw new ErrorUsuario('Estado no válido');
  const nota = texto(req.body?.nota, 1000);
  if (estado === 'incidencia') {
    const tipo = TIPOS_INCIDENCIA.includes(req.body?.tipo) ? req.body.tipo : 'otro';
    pedido.incidencia = { tipo, nota, fecha: new Date() };
  }
  if (estado === 'entregado_agencia' && !pedido.entregadoAgenciaEn) pedido.entregadoAgenciaEn = new Date();
  pedido.estado = estado;
  pedido.historial.push(apunte(req, estado, nota || undefined));
  await pedido.save();
  res.json(pedido);
});

module.exports = router;
module.exports.apunte = apunte;
