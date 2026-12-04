// Dónde se guardan las porras: MongoDB Atlas si hay MONGO_URI; si no, en memoria (solo para probar).
//
// Colecciones (base «porra», aparte de la antigua «redly»):
//   grupos         { _id: codigo, nombre, competicion, creado }
//   miembros       { _id, grupo, apodo, apodoNorm, tokenHash, creado }
//   pronosticos    { grupo, miembro, partido, local, visitante, hora }
//   competiciones  { _id: código de competición, hora, partidos }  ← copia de los datos de fútbol,
//                  para no perderlos cuando Render duerme el servidor.
const config = require('./config');

function crearMemoria() {
  const grupos = new Map();
  const miembros = new Map();
  const pronosticos = new Map(); // `${grupo}|${miembro}|${partido}` -> doc
  const competiciones = new Map();
  return {
    tipo: 'memoria',
    async crearGrupo(g) {
      if (grupos.has(g._id)) return false;
      grupos.set(g._id, { ...g });
      return true;
    },
    async grupo(codigo) {
      return grupos.get(codigo) ?? null;
    },
    async crearMiembro(m) {
      for (const x of miembros.values()) if (x.grupo === m.grupo && x.apodoNorm === m.apodoNorm) return false;
      miembros.set(m._id, { ...m });
      return true;
    },
    async miembroPorToken(tokenHash) {
      for (const x of miembros.values()) if (x.tokenHash === tokenHash) return x;
      return null;
    },
    async miembros(grupo) {
      return [...miembros.values()].filter((x) => x.grupo === grupo);
    },
    async guardarPronostico(p) {
      pronosticos.set(`${p.grupo}|${p.miembro}|${p.partido}`, { ...p });
    },
    async pronosticos(grupo) {
      return [...pronosticos.values()].filter((x) => x.grupo === grupo);
    },
    async competicion(codigo) {
      return competiciones.get(codigo) ?? null;
    },
    async guardarCompeticion(codigo, datos) {
      competiciones.set(codigo, { _id: codigo, ...datos });
    },
  };
}

async function crearMongo() {
  const { MongoClient } = require('mongodb');
  const cliente = new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 10_000 });
  await cliente.connect();
  const db = cliente.db(config.mongoDb);
  const grupos = db.collection('grupos');
  const miembros = db.collection('miembros');
  const pronosticos = db.collection('pronosticos');
  const competiciones = db.collection('competiciones');
  await Promise.all([
    miembros.createIndex({ grupo: 1, apodoNorm: 1 }, { unique: true }),
    miembros.createIndex({ tokenHash: 1 }, { unique: true }),
    pronosticos.createIndex({ grupo: 1, miembro: 1, partido: 1 }, { unique: true }),
  ]);
  const duplicado = (err) => err?.code === 11000;
  return {
    tipo: 'mongo',
    async crearGrupo(g) {
      try {
        await grupos.insertOne(g);
        return true;
      } catch (err) {
        if (duplicado(err)) return false;
        throw err;
      }
    },
    grupo: (codigo) => grupos.findOne({ _id: codigo }),
    async crearMiembro(m) {
      try {
        await miembros.insertOne(m);
        return true;
      } catch (err) {
        if (duplicado(err)) return false;
        throw err;
      }
    },
    miembroPorToken: (tokenHash) => miembros.findOne({ tokenHash }),
    miembros: (grupo) => miembros.find({ grupo }).toArray(),
    async guardarPronostico(p) {
      const { grupo, miembro, partido, ...resto } = p;
      await pronosticos.updateOne({ grupo, miembro, partido }, { $set: resto }, { upsert: true });
    },
    pronosticos: (grupo) => pronosticos.find({ grupo }, { projection: { _id: 0 } }).toArray(),
    competicion: (codigo) => competiciones.findOne({ _id: codigo }),
    async guardarCompeticion(codigo, datos) {
      await competiciones.replaceOne({ _id: codigo }, { _id: codigo, ...datos }, { upsert: true });
    },
  };
}

let almacen = null;

async function iniciarAlmacen() {
  almacen = config.mongoUri ? await crearMongo() : crearMemoria();
  return almacen;
}

function obtenerAlmacen() {
  if (!almacen) throw new Error('El almacén no está iniciado');
  return almacen;
}

module.exports = { iniciarAlmacen, obtenerAlmacen, crearMemoria };
