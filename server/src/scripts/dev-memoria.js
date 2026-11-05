// Arranca el servidor con una base de datos temporal en memoria (se borra al parar).
// Sirve para probar sin tocar los datos reales. Crea el usuario "prueba" / "prueba1234".
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { MongoMemoryServer } = require('mongodb-memory-server');
const config = require('../config');
const { crearApp } = require('../app');
const Usuario = require('../models/usuario');

async function main() {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  config.jwtSecret = config.jwtSecret || 'secreto-solo-para-pruebas-en-local-0123456789';
  await Usuario.create({
    usuario: 'prueba', nombre: 'Prueba', empresaId: config.empresaId,
    passwordHash: await bcrypt.hash('prueba1234', 10),
  });
  crearApp().listen(config.puerto, () => {
    console.log(`Servidor de PRUEBA (datos en memoria) en http://localhost:${config.puerto}`);
    console.log('Usuario: prueba   Contraseña: prueba1234');
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
