const config = require('./config');
const { iniciarAlmacen } = require('./almacen');
const { crearApp } = require('./app');

async function arrancar() {
  if (!config.footballDataToken) {
    console.warn('Aviso: falta FOOTBALL_DATA_TOKEN. La web arranca, pero sin partidos.');
  }
  if (!config.mongoUri) {
    console.warn('Aviso: falta MONGO_URI. Los grupos se guardan en memoria y se pierden al reiniciar.');
  }
  const almacen = await iniciarAlmacen();
  console.log(`Porras guardadas en: ${almacen.tipo === 'mongo' ? `MongoDB (base «${config.mongoDb}»)` : 'memoria'}`);
  crearApp().listen(config.puerto, () => console.log(`Redly en http://localhost:${config.puerto}`));
}

arrancar().catch((err) => {
  console.error('No se ha podido arrancar:', err.message);
  process.exit(1);
});
