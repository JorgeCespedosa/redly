const config = require('./config');
const { crearApp } = require('./app');

if (!config.rapidapiKey) {
  console.warn('Aviso: falta RAPIDAPI_KEY. La web arranca, pero sin datos de fútbol.');
}
crearApp().listen(config.puerto, () => console.log(`Redly en http://localhost:${config.puerto}`));
