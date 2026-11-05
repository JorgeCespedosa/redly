const { Schema, model } = require('mongoose');

const usuarioSchema = new Schema({
  empresaId: { type: String, required: true, index: true },
  usuario: { type: String, required: true, unique: true, lowercase: true, trim: true },
  nombre: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true },
  activo: { type: Boolean, default: true },
}, { timestamps: true });

module.exports = model('Usuario', usuarioSchema, 'usuarios');
