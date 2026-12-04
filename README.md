# Redly

Herramienta interna para apuntar pedidos una sola vez y sacar de ahí las etiquetas,
la hoja de entrega al transportista, la comprobación de la carga y los datos para reclamar.
Está en https://www.redly.es (antes, la newsletter Redly, que ya no existe).

- `server/`: Node + Express + MongoDB (Mongoose). Sirve la API en `/api` y la web compilada.
- `client/`: Angular (componentes standalone).

## Probar en local sin tocar datos reales

```bash
npm ci --prefix server && npm ci --prefix client
npm run build --prefix client
npm run dev:memoria --prefix server
```

Abre http://localhost:3000 y entra con `prueba` / `prueba1234`. La base de datos vive en
memoria y se borra al parar el servidor (la primera vez descarga MongoDB, unos 800 MB).

Para trabajar en la web con recarga automática, con el servidor anterior en marcha:
`npm start --prefix client` y abre http://localhost:4200.

## Con la base de datos de verdad

Los scripts leen el `.env` de la raíz del proyecto (el de la antigua newsletter ya tiene
`MONGO_URI`) o `server/.env` (ver `server/.env.example`). La base de datos es `redly`.

1. Crea los usuarios (no hay registro público):
   `npm run usuario --prefix server -- maria "María" unaContraseñaLarga`
   Repetir el comando con el mismo usuario cambia su contraseña.
2. `npm run dev --prefix server`

## Despliegue (Render)

Es el mismo servicio `redly` de Render que tenía la newsletter, con sus dominios
(redly.es y www.redly.es) y su `MONGO_URI`. Cada push a `main` despliega solo.
`render.yaml` define el servicio; `JWT_SECRET` lo genera Render.

Plan gratuito: el servidor se duerme tras 15 minutos sin visitas y la primera apertura
tarda ~50 s. Para evitarlo, Render → servicio → Settings → Instance type → Starter.

## Copias de seguridad

`.github/workflows/backup.yml` hace cada noche un `mongodump` cifrado de la base `redly`
y lo guarda 30 días como artefacto de GitHub Actions. Necesita los secretos `MONGO_URI`
y `BACKUP_PASSWORD`. Lánzalo una vez a mano (Actions → Copia de seguridad → Run workflow).

Restaurar una copia:

```bash
gpg -d redly-AAAA-MM-DD.archive.gpg > redly.archive
mongorestore --uri="$MONGO_URI" --archive=redly.archive --gzip
```

## Retirada de la newsletter (una sola vez)

`npm run retirar-newsletter --prefix server` guarda los suscriptores en un CSV en la raíz
y cuenta los datos de la newsletter. Con `-- --borrar` además los borra. No toca los pedidos.

## Imprimir etiquetas (impresora térmica 100×150 mm)

En el PC con Windows, una vez:

1. Panel de control → Impresoras → impresora de etiquetas → Preferencias de impresión:
   tamaño de papel 100×150 mm (4×6"), orientación vertical.
2. En Chrome o Edge, al imprimir: esa impresora, márgenes «Ninguno», escala 100 %,
   sin «Encabezados y pies de página». Chrome lo recuerda para la próxima vez.

La hoja de entrega se imprime en A4 en la impresora normal.

## Escanear cajas

Cada etiqueta lleva un código CODE128 (`261105-K7Q4-1` = caja 1 del pedido 261105-K7Q4). Se puede leer:

- Con la cámara del móvil: botón «Escanear con la cámara». Solo funciona con `https://`
  (en Render sí; en pruebas desde el móvil por la red de casa, no).
- Con un lector USB o Bluetooth: se pone el cursor en la casilla del código y se escanea.
  El lector escribe el código y pulsa Intro él solo.

Dónde se usa:

- **Pedidos → Buscar una caja**: abre el pedido de esa caja.
- **Hoja de entrega → Comprobar la carga**: se escanea cada caja al subirla al camión.
  Marca las leídas, dice cuáles faltan y avisa (pitido grave) si una caja no es de esa hoja.
  Las lecturas quedan guardadas con la hora para poder reclamar.

## Reglas que hay que respetar

- El campo `contenido` de un pedido NUNCA aparece en la etiqueta.
- Una vez entregado a la agencia, un pedido ya no deja cambiar cajas, pesos ni dirección
  (son la prueba para reclamar). Solo las observaciones.
- Cada cambio de estado queda en `historial`, con quién y cuándo.
- Eliminar un pedido (botón en su ficha o al editarlo) es recuperable: se marca
  `eliminado: true` y deja de verse en la app, pero sigue en la base de datos. Para
  recuperarlo, poner `eliminado: false` en ese documento de la colección `pedidos`.

## Buscador de paquetes (`/buscar`)

Página pública para buscar un envío de cualquier agencia por su número de seguimiento.
Usa la API [Track.Global](https://rapidapi.com/trackglobal/api/track-global) de RapidAPI
(`GET /search?track=NÚMERO`), que detecta la agencia sola.

- La clave va en Render → Environment → `RAPIDAPI_KEY`. Solo la usa el servidor; el navegador
  nunca la ve. Sin clave, la página dice que el buscador aún no está activado.
- Para no gastar el plan gratuito: cada número se guarda 15 minutos, cada persona puede hacer
  6 búsquedas cada 10 minutos y hay un tope diario (`PAQUETES_MAX_AL_DIA`, 10 por defecto).
- La API tarda unos 12 segundos por consulta; la página lo avisa.
