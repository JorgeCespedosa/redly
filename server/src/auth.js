const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const config = require('./config');
const Usuario = require('./models/usuario');

const router = express.Router();

// Máximo 10 intentos de login cada 15 minutos por IP.
const limiteLogin = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Demasiados intentos. Espera unos minutos y vuelve a probar.' },
});

router.post('/login', limiteLogin, async (req, res) => {
  const usuario = String(req.body?.usuario || '').toLowerCase().trim();
  const password = String(req.body?.password || '');
  const u = await Usuario.findOne({ usuario, activo: true });
  if (!u || !(await bcrypt.compare(password, u.passwordHash))) {
    return res.status(401).json({ error: 'Usuario o contraseña incorrectos' });
  }
  const token = jwt.sign(
    { sub: String(u._id), nombre: u.nombre, empresaId: u.empresaId },
    config.jwtSecret,
    { expiresIn: config.jwtDuracion },
  );
  res.json({ token, nombre: u.nombre });
});

// Protege todo lo que va detrás: sin token válido no se ve ningún dato.
function requiereLogin(req, res, next) {
  const cabecera = req.headers.authorization || '';
  const token = cabecera.startsWith('Bearer ') ? cabecera.slice(7) : null;
  if (!token) return res.status(401).json({ error: 'Tienes que entrar con tu usuario' });
  try {
    const datos = jwt.verify(token, config.jwtSecret);
    req.usuario = { id: datos.sub, nombre: datos.nombre, empresaId: datos.empresaId };
    next();
  } catch {
    res.status(401).json({ error: 'La sesión ha caducado. Vuelve a entrar.' });
  }
}

module.exports = { router, requiereLogin };
