# Redly · Fútbol en directo

Web pública de fútbol en https://www.redly.es: partidos del día con resultados en directo,
ficha de cada partido (goles, tarjetas, cambios, estadísticas y alineaciones) y clasificaciones
de LaLiga, Champions, LaLiga Hypermotion, Premier, Serie A, Bundesliga y Ligue 1.

Los datos vienen de [FootApi](https://rapidapi.com/fluis.lacasse/api/footapi7) (RapidAPI),
que usa la misma estructura de datos que SofaScore.

- `server/`: Node + Express. Hace de intermediario con FootApi (la clave nunca llega al
  navegador), traduce los datos a un formato propio en español y los guarda en memoria.
- `client/`: Angular (componentes standalone). Pantallas: `/` (partidos por día y país),
  `/partido/:id`, `/clasificacion/:competición` y páginas legales.

## Cupo de la API

FootApi gratis (Basic) da **50 consultas al día**; Pro (9,99 $/mes) da 15.000 al día.
Para que alcance, el servidor:

- pide los partidos de un día por país (España, Europa, Inglaterra, Italia, Alemania, Francia): una consulta por país y día;
- guarda cada respuesta en memoria: partidos de hoy 5 min, partido en juego 2 min,
  partidos terminados y días pasados varias horas, clasificaciones 1 hora;
- alarga esos tiempos cuando queda poco cupo del día;
- no pasa de `FUTBOL_MAX_AL_DIA` consultas al día (45 por defecto) y, si se agota,
  sigue enseñando los últimos datos guardados;
- pide estadísticas y alineaciones solo cuando alguien abre esa pestaña;
- no descarga escudos (cada imagen gastaría una consulta): se dibujan con los colores del equipo.

Con el plan gratis la web funciona, pero los datos se refrescan poco cuando hay muchas visitas.
Para resultados en directo de verdad, plan Pro y `FUTBOL_MAX_AL_DIA=14000`.

`GET /api/futbol/cupo` dice cuántas consultas se han gastado hoy.

## Configuración (Render → servicio redly → Environment)

- `RAPIDAPI_KEY`: clave de RapidAPI, con suscripción a FootApi.
- `FUTBOL_MAX_AL_DIA`: tope diario de consultas a FootApi (45 con el plan gratis).

## Probar en local

```bash
npm ci --prefix server && npm ci --prefix client
npm run build --prefix client
RAPIDAPI_KEY=tu-clave npm start --prefix server
```

Abre http://localhost:3000. Para trabajar en la web con recarga automática, con el servidor
anterior en marcha: `npm start --prefix client` y abre http://localhost:4200.

Para probar sin gastar cupo se puede apuntar el servidor a una API de mentira con
`FOOTAPI_URL=http://localhost:PUERTO`.

## Historia

Antes, Redly fue una newsletter y después una herramienta de pedidos y etiquetas para
una empresa de jamones. Ese código sigue en el historial de git. Sus datos (pedidos, clientes)
siguen en la base de datos `redly` de MongoDB Atlas, de la que `.github/workflows/backup.yml`
hace una copia cifrada cada noche mientras exista.
