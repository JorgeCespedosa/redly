const { Schema, model } = require('mongoose');

const clienteSchema = new Schema({
  empresaId: { type: String, required: true },
  nombre: { type: String, required: true, trim: true },
  nombreBusqueda: { type: String, required: true },
  telefono: { type: String, required: true, trim: true },
  email: { type: String, trim: true, lowercase: true },
  direccion: { type: String, required: true, trim: true },
  cp: { type: String, required: true, match: /^\d{5}$/ },
  localidad: { type: String, required: true, trim: true },
  provincia: { type: String, required: true, trim: true },
  ultimoPedidoEn: Date,
}, { timestamps: true });

clienteSchema.index({ empresaId: 1, nombreBusqueda: 1 });

module.exports = model('Cliente', clienteSchema, 'clientes');
