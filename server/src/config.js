// Toda la configuración sale de variables de entorno (en Render: servicio redly → Environment).
const config = {
  puerto: Number(process.env.PORT) || 3000,
  // Clave de RapidAPI (la misma sirve para todas las APIs a las que estés suscrito).
  rapidapiKey: process.env.RAPIDAPI_KEY || '',
  footapiHost: process.env.FOOTAPI_HOST || 'footapi7.p.rapidapi.com',
  // Solo para pruebas en local contra una API de mentira.
  footapiUrl: process.env.FOOTAPI_URL || '',
  // Tope de consultas a FootApi al día. Plan Pro: 15.000/día; nos paramos antes para no pagar extra
  // (el Pro cobra cada consulta de más). Si se vuelve al plan gratuito (50/día), poner FUTBOL_MAX_AL_DIA=45.
  maxConsultasDia: Number(process.env.FUTBOL_MAX_AL_DIA) || 14000,
};

module.exports = config;
