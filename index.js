/**
 * Envía la newsletter de hoy a mano (sin esperar a las 8:00).
 *
 *   npm run send            envía si todavía no se ha enviado hoy
 *   npm run send -- --force envía aunque ya se haya enviado hoy
 *   npm run send -- --to tu@email.com   prueba a una sola dirección (no toca la BD)
 *   npm run send -- --preview preview.html  genera el HTML sin enviar nada
 *
 * También sirve para lanzarlo desde un cron externo en lugar de usar el
 * programador interno de server.js. Usa la misma base de datos (MONGO_URI).
 */

try {
  process.loadEnvFile();
} catch {}

const db = require("./src/db");
const { runDailySend, sendTest, preview } = require("./src/newsletter");

const arg = (flag) => (process.argv.includes(flag) ? process.argv[process.argv.indexOf(flag) + 1] : null);
async function main() {
  await db.connect();
  try {
    if (arg("--to")) await sendTest(arg("--to"));
    else if (arg("--preview")) await preview(arg("--preview"));
    else await runDailySend({ force: process.argv.includes("--force") });
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error("Error:", err.message);
  process.exitCode = 1;
});
