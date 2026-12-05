const path = require('path');
const fs = require('fs');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');

// La web compilada (npm run build en client/).
const CARPETA_WEB = path.join(__dirname, '..', '..', 'client', 'dist', 'client', 'browser');

function crearApp() {
  const app = express();
  app.set('trust proxy', 1); // Render va detrás de un proxy (necesario para el límite por IP)

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
      },
    },
  }));
  app.use(compression());

  app.get('/api/salud', (req, res) => res.json({ ok: true }));
  app.use('/api/escudo', require('./escudos'));
  app.use('/api/futbol', require('./futbol'));
  app.use('/api/avisos', require('./avisos').router);
  app.use('/api', (req, res) => res.status(404).json({ error: 'No existe' }));

  if (fs.existsSync(CARPETA_WEB)) {
    // Los ficheros con hash en el nombre se pueden guardar en caché mucho tiempo; index.html, nunca.
    app.use(express.static(CARPETA_WEB, {
      index: false,
      setHeaders: (res, ruta) => {
        if (/-[0-9A-Z]{8,}\.(js|css)$/.test(ruta)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
      },
    }));
    app.get('/{*ruta}', (req, res) => {
      res.set('Cache-Control', 'no-cache');
      res.sendFile(path.join(CARPETA_WEB, 'index.html'));
    });
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.estado) return res.status(err.estado).json({ error: err.message });
    console.error(err);
    res.status(500).json({ error: 'Error en el servidor. Vuelve a probar en un momento.' });
  });

  return app;
}

module.exports = { crearApp };
