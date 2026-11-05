# Pedidos

Herramienta interna para apuntar pedidos una sola vez y sacar de ahí las etiquetas,
la hoja de entrega al transportista y (próximamente) el aviso al cliente.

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

1. Copia `server/.env.example` como `server/.env` y rellénalo.
2. Crea los usuarios (no hay registro público):
   `npm run usuario --prefix server -- maria "María" unaContraseñaLarga`
   Repetir el comando con el mismo usuario cambia su contraseña.
3. `npm run dev --prefix server`

## Desplegar en Render

1. Sube este repositorio a GitHub (privado).
2. En Render: New → Blueprint → elige el repositorio. Usa `render.yaml`.
3. Pega `MONGODB_URI` en las variables de entorno. `JWT_SECRET` se genera solo.
4. En Atlas → Network Access, permite las IP de Render (o `0.0.0.0/0`, con contraseña fuerte).
5. Crea los usuarios desde tu PC apuntando a la base de datos de producción (paso 2 de arriba).

Render da HTTPS automáticamente.

## Copias de seguridad

`.github/workflows/backup.yml` hace cada noche un `mongodump` cifrado y lo guarda 30 días
como artefacto de GitHub Actions. Necesita los secretos `MONGODB_URI` y `BACKUP_PASSWORD`.
Lánzalo una vez a mano (Actions → Copia de seguridad → Run workflow) para comprobar que va.

Restaurar una copia:

```bash
gpg -d pedidos-AAAA-MM-DD.archive.gpg > pedidos.archive
mongorestore --uri="$MONGODB_URI" --archive=pedidos.archive --gzip
```

## Imprimir etiquetas (impresora térmica 100×150 mm)

En el PC con Windows, una vez:

1. Panel de control → Impresoras → impresora de etiquetas → Preferencias de impresión:
   tamaño de papel 100×150 mm (4×6"), orientación vertical.
2. En Chrome o Edge, al imprimir: esa impresora, márgenes «Ninguno», escala 100 %,
   sin «Encabezados y pies de página». Chrome lo recuerda para la próxima vez.

La hoja de entrega se imprime en A4 en la impresora normal.

## Escanear cajas

Cada etiqueta lleva un código CODE128 (`P0001-1` = pedido 1, caja 1). Se puede leer:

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
