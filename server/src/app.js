const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const { router: authRouter, requiereLogin } = require('./auth');

// La app web compilada (npm run build en client/).
const CARPETA_WEB = path.join(__dirname, '..', '..', 'client', 'dist', 'client', 'browser');

function crearApp() {
  const app = express();
  app.set('trust proxy', 1); // Render va detrás de un proxy (necesario para el límite de login)

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
      },
    },
  }));
  app.use(compression());
  app.use(express.json({ limit: '200kb' }));

  app.get('/api/salud', (req, res) => res.json({ ok: true }));
  app.use('/api/auth', authRouter);
  app.use('/api/seguimiento', require('./routes/seguimiento')); // público: sin datos personales
  app.use('/api/paquetes', require('./routes/paquetes')); // público: buscador de paquetes (RapidAPI)
  app.use('/api', requiereLogin);
  app.use('/api/clientes', require('./routes/clientes'));
  app.use('/api/pedidos', require('./routes/pedidos'));
  app.use('/api/entregas', require('./routes/entregas'));
  app.use('/api', (req, res) => res.status(404).json({ error: 'No existe' }));

  if (fs.existsSync(CARPETA_WEB)) {
    // Los ficheros con hash en el nombre se pueden guardar en caché mucho tiempo; index.html, nunca.
    app.use(express.static(CARPETA_WEB, {
      index: false,
      setHeaders: (res, ruta) => {
        if (/\.[0-9a-z]{8,}\.(js|css)$/i.test(ruta) || /-[0-9A-Z]{8,}\.(js|css)$/.test(ruta)) {
          res.set('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }));
    app.get('/{*ruta}', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(CARPETA_WEB, 'index.html'));
    });
  }

  // Errores: los de validación se muestran tal cual; el resto, mensaje genérico.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.estado) return res.status(err.estado).json({ error: err.message });
    if (err.name === 'ValidationError') return res.status(400).json({ error: 'Hay datos incorrectos en el formulario' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'El archivo es demasiado grande' });
    console.error(err);
    res.status(500).json({ error: 'Error en el servidor. Vuelve a probar en un momento.' });
  });

  return app;
}

module.exports = { crearApp };
