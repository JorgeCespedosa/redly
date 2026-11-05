// Toda la configuración sale de variables de entorno (en local, del fichero .env).
const config = {
  puerto: Number(process.env.PORT) || 3000,
  // En Render se llama MONGO_URI (la variable que ya tenía Redly).
  mongoUri: process.env.MONGO_URI || process.env.MONGODB_URI,
  mongoDb: process.env.MONGO_DB || 'redly',
  jwtSecret: process.env.JWT_SECRET,
  jwtDuracion: process.env.JWT_DURACION || '30d',
  // Hoy solo hay una empresa. El campo existe para no rehacer los modelos en el futuro.
  empresaId: process.env.EMPRESA_ID || 'gil',
  zonaHoraria: 'Europe/Madrid',
};

module.exports = config;
