// Alta o cambio de contraseña de un usuario (no hay registro público).
// Uso:  npm run usuario -- <usuario> "<Nombre visible>" <contraseña>
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const config = require('../config');
const { conectar } = require('../db');
const Usuario = require('../models/usuario');

async function main() {
  const [usuario, nombre, password] = process.argv.slice(2);
  if (!usuario || !nombre || !password) {
    console.log('Uso: npm run usuario -- <usuario> "<Nombre visible>" <contraseña>');
    process.exit(1);
  }
  if (password.length < 8) throw new Error('La contraseña debe tener al menos 8 caracteres');
  await conectar(config.mongoUri, config.mongoDb);
  const passwordHash = await bcrypt.hash(password, 12);
  await Usuario.findOneAndUpdate(
    { usuario: usuario.toLowerCase() },
    { usuario: usuario.toLowerCase(), nombre, passwordHash, empresaId: config.empresaId, activo: true },
    { upsert: true },
  );
  console.log(`Usuario "${usuario}" guardado`);
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
