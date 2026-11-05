const config = require('./config');

// "2026-12-18" en hora de Madrid, que es lo que cuenta como "el día" de un pedido o entrega.
const formatoDia = new Intl.DateTimeFormat('sv-SE', {
  timeZone: config.zonaHoraria, year: 'numeric', month: '2-digit', day: '2-digit',
});
function diaDe(fecha = new Date()) {
  return formatoDia.format(fecha);
}

// "José  Pérez" -> "jose perez" (para buscar sin importar tildes ni mayúsculas).
function normalizar(texto = '') {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().trim().replace(/\s+/g, ' ');
}

function escaparRegex(texto) {
  return texto.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const esDia = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);

// Error con mensaje pensado para mostrárselo tal cual al usuario.
class ErrorUsuario extends Error {
  constructor(mensaje, estado = 400) {
    super(mensaje);
    this.estado = estado;
  }
}

module.exports = { diaDe, normalizar, escaparRegex, esDia, ErrorUsuario };
