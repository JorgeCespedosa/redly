// Toda la configuración sale de variables de entorno (en Render: servicio redly → Environment).
const config = {
  puerto: Number(process.env.PORT) || 3000,
  // Clave gratuita de football-data.org (https://www.football-data.org/client/register).
  footballDataToken: process.env.FOOTBALL_DATA_TOKEN || '',
  // Solo para pruebas en local contra una API de mentira.
  footballDataUrl: process.env.FOOTBALL_DATA_URL || 'https://api.football-data.org',
  // Plan gratuito: 10 consultas por minuto. Dejamos margen.
  maxConsultasMinuto: Number(process.env.FOOTBALL_DATA_POR_MINUTO) || 8,
  // MongoDB Atlas (la misma cadena de conexión de siempre). Sin ella, todo se guarda en memoria
  // y se pierde al reiniciar: sirve para probar en local, no para producción.
  mongoUri: process.env.MONGO_URI || '',
  mongoDb: process.env.MONGO_DB || 'porra',
};

module.exports = config;
