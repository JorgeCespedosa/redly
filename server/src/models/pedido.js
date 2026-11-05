const { Schema, model } = require('mongoose');

const ESTADOS = ['pendiente', 'preparado', 'entregado_agencia', 'entregado_cliente', 'incidencia'];
const TIPOS_INCIDENCIA = ['no_llegado', 'caja_abierta', 'peso_distinto', 'otro'];

// Copia de la dirección en el momento del pedido: si el cliente cambia de dirección,
// los pedidos antiguos siguen diciendo a dónde se mandaron de verdad.
const destinatarioSchema = new Schema({
  nombre: { type: String, required: true, trim: true },
  telefono: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true },
  direccion: { type: String, required: true, trim: true },
  cp: { type: String, required: true, match: /^\d{5}$/ },
  localidad: { type: String, required: true, trim: true },
  provincia: { type: String, required: true, trim: true },
}, { _id: false });

const cajaSchema = new Schema({
  n: { type: Number, required: true },
  pesoKg: { type: Number, required: true, min: 0.01, max: 200 },
  codigo: { type: String, required: true }, // 261105-K7Q4-1
}, { _id: false });

const historialSchema = new Schema({
  estado: { type: String, enum: ESTADOS, required: true },
  fecha: { type: Date, default: Date.now },
  usuarioId: { type: Schema.Types.ObjectId, ref: 'Usuario' },
  usuarioNombre: String,
  nota: String,
}, { _id: false });

const pedidoSchema = new Schema({
  empresaId: { type: String, required: true },
  numero: { type: Number, required: true },
  codigo: { type: String, required: true }, // 261105-K7Q4
  dia: { type: String, required: true },    // "2026-12-18": día de alta en hora de Madrid
  clienteId: { type: Schema.Types.ObjectId, ref: 'Cliente' },
  destinatario: { type: destinatarioSchema, required: true },
  cajas: {
    type: [cajaSchema],
    validate: [(v) => v.length >= 1 && v.length <= 50, 'Entre 1 y 50 cajas'],
  },
  contenido: { type: String, trim: true, default: '' },     // NUNCA se imprime en la etiqueta
  observaciones: { type: String, trim: true, default: '' }, // internas
  estado: { type: String, enum: ESTADOS, default: 'pendiente' },
  historial: [historialSchema],
  entregaId: { type: Schema.Types.ObjectId, ref: 'Entrega' },
  entregadoAgenciaEn: Date,
  seguimiento: { type: String, trim: true, default: '' },
  incidencia: {
    tipo: { type: String, enum: TIPOS_INCIDENCIA },
    nota: String,
    fecha: Date,
  },
  creadoPor: { type: Schema.Types.ObjectId, ref: 'Usuario' },
  // Borrado recuperable: el pedido deja de verse en la app pero sigue en la base de datos.
  eliminado: { type: Boolean, default: false },
  eliminadoEn: Date,
  eliminadoPor: String,
}, { timestamps: true });

pedidoSchema.index({ empresaId: 1, numero: 1 }, { unique: true });
pedidoSchema.index({ empresaId: 1, codigo: 1 }, { unique: true });
pedidoSchema.index({ empresaId: 1, 'cajas.codigo': 1 });
pedidoSchema.index({ empresaId: 1, dia: -1 });
pedidoSchema.index({ empresaId: 1, estado: 1 });

pedidoSchema.virtual('totalKg').get(function () {
  return Math.round((this.cajas || []).reduce((s, c) => s + c.pesoKg, 0) * 100) / 100;
});
pedidoSchema.set('toJSON', { virtuals: true });

const Pedido = model('Pedido', pedidoSchema, 'pedidos');

// Filtro para no mostrar los pedidos eliminados ($ne: los pedidos antiguos no tienen el campo).
const VISIBLES = { eliminado: { $ne: true } };

module.exports = { Pedido, ESTADOS, TIPOS_INCIDENCIA, VISIBLES };
