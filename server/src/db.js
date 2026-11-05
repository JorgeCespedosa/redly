const mongoose = require('mongoose');

async function conectar(uri, dbName) {
  if (!uri) throw new Error('Falta la variable MONGO_URI');
  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 15000 });
  console.log(`MongoDB conectado (base ${dbName})`);
}

module.exports = { conectar };
