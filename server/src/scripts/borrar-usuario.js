// Borra un usuario de la app (ya no podrá entrar).
// Uso:  npm run borrar-usuario -- <usuario>
// Sus pedidos siguen como estaban: en el historial queda su nombre.
const mongoose = require('mongoose');
const config = require('../config');
const { conectar } = require('../db');
const Usuario = require('../models/usuario');

async function main() {
  const usuario = (process.argv[2] || '').toLowerCase().trim();
  if (!usuario) {
    console.log('Uso: npm run borrar-usuario -- <usuario>');
    process.exit(1);
  }
  await conectar(config.mongoUri, config.mongoDb);
  const r = await Usuario.deleteOne({ usuario });
  console.log(r.deletedCount ? `Usuario "${usuario}" borrado` : `No existe el usuario "${usuario}"`);
  const quedan = await Usuario.find().select('usuario nombre').lean();
  console.log('Usuarios que quedan:', quedan.length ? quedan.map((u) => `${u.usuario} (${u.nombre})`).join(', ') : 'ninguno');
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
