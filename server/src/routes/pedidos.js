const express = require('express');
const mongoose = require('mongoose');
const { Pedido, ESTADOS, TIPOS_INCIDENCIA } = require('../models/pedido');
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

  const pesos = Array.isArray(body?.pesos) ? body.pesos.map(leerPeso) : [];
  if (pesos.length < 1 || pesos.length > 50) throw new ErrorUsuario('El número de cajas debe estar entre 1 y 50');
  pesos.forEach((p, i) => {
    if (!(p > 0 && p <= 200)) throw new ErrorUsuario(`Revisa el peso de la caja ${i + 1}`);
  });

  return {
    destinatario,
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

// Lista con filtros: desde, hasta (AAAA-MM-DD), estado (uno, varios separados por comas
// o "abiertos"), q (nombre, localidad o número) e ids (para imprimir etiquetas de varios).
router.get('/', async (req, res) => {
  const { desde, hasta, estado, q, ids } = req.query;
  const filtro = { empresaId: req.usuario.empresaId };
  if (ids) {
    filtro._id = { $in: String(ids).split(',').filter(idValido).slice(0, 300) };
  } else {
    if (esDia(desde) || esDia(hasta)) {
      filtro.dia = {};
      if (esDia(desde)) filtro.dia.$gte = desde;
      if (esDia(hasta)) filtro.dia.$lte = hasta;
    }
    if (estado === 'abiertos') filtro.estado = { $in: ABIERTOS };
    else if (estado) {
      const lista = String(estado).split(',').filter((e) => ESTADOS.includes(e));
      if (lista.length) filtro.estado = { $in: lista };
    }
    if (q && String(q).trim()) {
      const limpio = String(q).trim();
      // "P-0001", "P0001", "P0001-1" (código de caja) o "1" -> pedido número 1
      const codigo = limpio.match(/^p?-?(\d{1,6})(?:-\d+)?$/i);
      const num = codigo ? Number(codigo[1]) : 0;
      const re = new RegExp(escaparRegex(limpio), 'i');
      filtro.$or = [{ 'destinatario.nombre': re }, { 'destinatario.localidad': re }];
      if (num) filtro.$or.push({ numero: num });
    }
  }
  const pedidos = await Pedido.find(filtro).select('-historial').sort({ numero: ids ? 1 : -1 }).limit(500);
  res.json(pedidos);
});

// Exportar a CSV por rango de fechas (día del pedido). Pensado para abrirlo con Excel en español:
// separador «;», coma decimal y BOM para que reconozca las tildes.
const TEXTO_ESTADO = {
  pendiente: 'Pendiente', preparado: 'Preparado', entregado_agencia: 'Entregado a agencia',
  entregado_cliente: 'Entregado al cliente', incidencia: 'Incidencia',
};
const TEXTO_INCIDENCIA = {
  no_llegado: 'No ha llegado', caja_abierta: 'Caja abierta o dañada', peso_distinto: 'Peso distinto', otro: 'Otro',
};
const decimal = (n) => String(Math.round(n * 100) / 100).replace('.', ',');
const fechaHoraMadrid = (d) => (d
  ? new Intl.DateTimeFormat('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }).format(d)
  : '');
function celda(valor) {
  let s = String(valor ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`; // que Excel no lo interprete como fórmula
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

router.get('/exportar', async (req, res) => {
  const { desde, hasta } = req.query;
  const filtro = { empresaId: req.usuario.empresaId };
  if (esDia(desde) || esDia(hasta)) {
    filtro.dia = {};
    if (esDia(desde)) filtro.dia.$gte = desde;
    if (esDia(hasta)) filtro.dia.$lte = hasta;
  }
  const pedidos = await Pedido.find(filtro).select('-historial').sort({ numero: 1 });

  const cabecera = ['Pedido', 'Fecha', 'Estado', 'Cliente', 'Teléfono', 'Email', 'Dirección', 'CP', 'Localidad',
    'Provincia', 'Cajas', 'Kg total', 'Peso por caja (kg)', 'Contenido', 'Observaciones',
    'Entregado al transportista', 'Incidencia', 'Nota de la incidencia'];
  const filas = pedidos.map((p) => [
    p.codigo, p.dia.split('-').reverse().join('/'), TEXTO_ESTADO[p.estado],
    // "+34 600…" -> "0034 600…": mismo número, y Excel no lo toma por una fórmula.
    p.destinatario.nombre, p.destinatario.telefono.replace(/^\+/, '00'), p.destinatario.email, p.destinatario.direccion,
    p.destinatario.cp, p.destinatario.localidad, p.destinatario.provincia,
    p.cajas.length, decimal(p.totalKg), p.cajas.map((c) => decimal(c.pesoKg)).join(' / '),
    p.contenido, p.observaciones, fechaHoraMadrid(p.entregadoAgenciaEn),
    p.incidencia?.tipo ? TEXTO_INCIDENCIA[p.incidencia.tipo] : '', p.incidencia?.nota,
  ]);
  const csv = '﻿' + [cabecera, ...filas].map((f) => f.map(celda).join(';')).join('\r\n') + '\r\n';

  const nombre = `pedidos_${esDia(desde) ? desde : 'inicio'}_${esDia(hasta) ? hasta : diaDe()}.csv`;
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', `attachment; filename="${nombre}"`);
  res.set('Cache-Control', 'no-store');
  res.send(csv);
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
