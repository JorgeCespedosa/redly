const mongoose = require('mongoose');

async function conectar(uri) {
  if (!uri) throw new Error('Falta la variable MONGODB_URI');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 15000 });
  console.log('MongoDB conectado');
}

module.exports = { conectar };
