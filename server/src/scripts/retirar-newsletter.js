// Retirada de la antigua newsletter de Redly (se usa una sola vez).
//
//   npm run retirar-newsletter              -> guarda los suscriptores en un CSV y cuenta lo que hay
//   npm run retirar-newsletter -- --borrar  -> lo mismo y, después, BORRA los datos de la newsletter
//
// El CSV se guarda en la carpeta raíz del proyecto (no se sube a git). Guárdalo fuera si lo quieres
// conservar y bórralo cuando ya no haga falta: contiene emails de personas.
// Solo toca las colecciones de la newsletter; los pedidos, clientes y usuarios no se tocan.
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');
const config = require('../config');
const { conectar } = require('../db');

const COLECCIONES_NEWSLETTER = ['subscribers', 'sends', 'issues', 'visits', 'salts', 'meta'];

function celda(v) {
  let s = v instanceof Date ? v.toISOString() : typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v ?? '');
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const borrar = process.argv.includes('--borrar');
  await conectar(config.mongoUri, config.mongoDb);
  const db = mongoose.connection.db;
  const existentes = new Set((await db.listCollections().toArray()).map((c) => c.name));

  console.log('\nDatos de la newsletter:');
  for (const nombre of COLECCIONES_NEWSLETTER) {
    const n = existentes.has(nombre) ? await db.collection(nombre).countDocuments() : 0;
    console.log(`  ${nombre.padEnd(12)} ${n}`);
  }

  // 1. Copia de los suscriptores, siempre antes de borrar nada.
  const subs = existentes.has('subscribers') ? await db.collection('subscribers').find().toArray() : [];
  const campos = [...new Set(subs.flatMap((s) => Object.keys(s)))].filter((k) => k !== '_id');
  const csv = '﻿' + [campos, ...subs.map((s) => campos.map((k) => s[k]))]
    .map((fila) => fila.map(celda).join(';')).join('\r\n') + '\r\n';
  const fecha = new Date().toISOString().slice(0, 10);
  const archivo = path.resolve(__dirname, '..', '..', '..', `redly-suscriptores-${fecha}.csv`);
  fs.writeFileSync(archivo, csv);
  console.log(`\nCopia de ${subs.length} suscriptores guardada en:\n  ${archivo}`);

  if (!borrar) {
    console.log('\nNo se ha borrado nada. Para borrar, vuelve a ejecutarlo con:  -- --borrar\n');
  } else {
    for (const nombre of COLECCIONES_NEWSLETTER) {
      if (existentes.has(nombre)) {
        await db.collection(nombre).drop();
        console.log(`  borrada: ${nombre}`);
      }
    }
    console.log('\nDatos de la newsletter borrados.\n');
  }
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
