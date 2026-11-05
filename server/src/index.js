const config = require('./config');
const { conectar } = require('./db');
const { crearApp } = require('./app');

async function main() {
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    throw new Error('JWT_SECRET debe tener al menos 32 caracteres');
  }
  await conectar(config.mongoUri, config.mongoDb);
  crearApp().listen(config.puerto, () => console.log(`Servidor en http://localhost:${config.puerto}`));
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
