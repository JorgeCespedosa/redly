# Redly · La porra de fútbol con tus amigos

Web pública en https://www.redly.es: creas un grupo, lo pasas por WhatsApp y cada uno pronostica
los partidos de una competición (LaLiga, Champions, Premier, Serie A, Bundesliga o Ligue 1).
3 puntos por resultado exacto, 1 por acertar quién gana o el empate. Gratis y sin registrarse.

- `server/`: Node + Express. Rutas `/api/porra/*`, datos de football-data.org y almacenamiento en MongoDB.
- `client/`: Angular (componentes standalone). Pantallas: `/` (mis porras, crear, entrar con código),
  `/p/:codigo` (unirse, pronósticos por jornada y clasificación) y páginas legales.

## Cómo funciona

- **Sin contraseñas.** Al crear o unirse a un grupo eliges un apodo y el servidor te da una clave secreta
  que se guarda en el navegador (`localStorage`). El servidor solo guarda su hash.
  Para usar la porra en otro móvil está el «enlace personal» (`/p/CODIGO#clave=…`).
- **Pronósticos** hasta que empieza cada partido. Los de los demás solo se ven cuando ya ha empezado.
- **Cuenta el resultado de los 90 minutos** (sin prórroga ni penaltis).
- La clasificación se calcula al momento a partir de los resultados y los pronósticos (no se guardan puntos).

## Datos de fútbol

[football-data.org](https://www.football-data.org), plan gratuito: 10 consultas por minuto, sin tope diario.
Los resultados llegan con algo de retraso, que para una porra no importa.

Una sola consulta trae la temporada entera de una competición. El servidor la guarda en memoria y en
MongoDB (colección `competiciones`, para no perderla cuando Render duerme el servicio) y la refresca
cada 10 minutos si hay partidos en juego o sin resultado, y cada 6 horas si no.

## Configuración (Render → servicio redly → Environment)

- `FOOTBALL_DATA_TOKEN`: clave gratuita de football-data.org (https://www.football-data.org/client/register).
- `MONGO_URI`: cadena de conexión de MongoDB Atlas (la misma de siempre).
- `MONGO_DB`: base donde se guardan las porras (`porra` por defecto, aparte de la antigua `redly`).

Sin `MONGO_URI` todo se guarda en memoria y se pierde al reiniciar: vale para probar en local.

## Probar en local

```bash
npm ci --prefix server && npm ci --prefix client
npm run build --prefix client
FOOTBALL_DATA_TOKEN=tu-clave npm start --prefix server
```

Abre http://localhost:3000. Para trabajar en la web con recarga automática, con el servidor
anterior en marcha: `npm start --prefix client` y abre http://localhost:4200.

Para probar sin conexión se puede apuntar el servidor a una API de mentira con
`FOOTBALL_DATA_URL=http://localhost:PUERTO`.

## Historia

Antes, Redly fue una newsletter, después una herramienta de pedidos y etiquetas para una empresa
de jamones y después una web de resultados en directo con FootApi. Ese código sigue en el historial de git.
Los datos de la herramienta de pedidos siguen en la base `redly` de MongoDB Atlas, de la que
`.github/workflows/backup.yml` hace una copia cifrada cada noche mientras exista.
