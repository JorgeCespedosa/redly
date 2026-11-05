const { Schema, model } = require('mongoose');

// Cada hoja de entrega generada. Se guarda para poder reimprimirla y para reclamar.
const entregaSchema = new Schema({
  empresaId: { type: String, required: true },
  dia: { type: String, required: true },
  generadaEn: { type: Date, default: Date.now },
  generadaPor: { type: Schema.Types.ObjectId, ref: 'Usuario' },
  generadaPorNombre: String,
  pedidoIds: [{ type: Schema.Types.ObjectId, ref: 'Pedido' }],
  totales: { pedidos: Number, cajas: Number, kg: Number },
  // La foto solo se carga cuando se pide expresamente.
  foto: {
    type: new Schema({ data: Buffer, mime: String, bytes: Number, subidaEn: Date }, { _id: false }),
    select: false,
  },
  tieneFoto: { type: Boolean, default: false },
  // Cajas leídas con la cámara o el lector al cargar el camión (comprobación de la recogida).
  cajasEscaneadas: [new Schema({
    codigo: String, fecha: Date, usuarioNombre: String,
  }, { _id: false })],
}, { timestamps: true });

entregaSchema.index({ empresaId: 1, dia: -1 });

module.exports = model('Entrega', entregaSchema, 'entregas');
