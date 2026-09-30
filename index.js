/**
 * Envía la newsletter de hoy a mano (sin esperar a las 8:00).
 *
 *   npm run send            envía si todavía no se ha enviado hoy
 *   npm run send -- --force envía aunque ya se haya enviado hoy
 *   npm run send -- --to tu@email.com   prueba a una sola dirección (no toca la BD)
 *   npm run send -- --preview preview.html  genera el HTML sin enviar nada
 *
 * También sirve para lanzarlo desde un cron externo en lugar de usar el
 * programador interno de server.js.
 */

try {
  process.loadEnvFile();
} catch {}

const { runDailySend, sendTest, preview } = require("./src/newsletter");

const arg = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null);
const run = arg("--to")
  ? sendTest(arg("--to"))
  : arg("--preview")
    ? preview(arg("--preview"))
    : runDailySend({ force: process.argv.includes("--force") });

run.catch((err) => {
  console.error("Error:", err.message);
  process.exitCode = 1;
});
