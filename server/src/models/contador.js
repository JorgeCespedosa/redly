const { Schema, model } = require('mongoose');

const contadorSchema = new Schema({ _id: String, seq: { type: Number, default: 0 } }, { versionKey: false });
const Contador = model('Contador', contadorSchema, 'contadores');

// Atómico: aunque dos personas guarden a la vez, nunca se repite el número.
async function siguienteNumero(nombre) {
  const c = await Contador.findOneAndUpdate(
    { _id: nombre }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' },
  );
  return c.seq;
}

module.exports = { Contador, siguienteNumero };
