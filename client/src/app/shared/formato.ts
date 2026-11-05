// Utilidades pequeñas de formato y validación, en español.

export const hoy = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Madrid' }).format(new Date());

// "2026-12-18" -> "18/12/2026"
export const fechaCorta = (dia: string) => (dia ? dia.split('-').reverse().join('/') : '');

export const fechaHora = (iso?: string) => iso
  ? new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  : '';

// 7.5 -> "7,5"
export const kg = (n: number) => (Math.round((n || 0) * 100) / 100).toLocaleString('es-ES', { maximumFractionDigits: 2 });

// "7,5" -> 7.5 (NaN si no es un número)
export const leerPeso = (s: string) => Number(String(s ?? '').replace(',', '.').trim());

// Provincia a partir de las dos primeras cifras del código postal.
const PROVINCIAS = [
  '', 'Álava', 'Albacete', 'Alicante', 'Almería', 'Ávila', 'Badajoz', 'Illes Balears', 'Barcelona', 'Burgos',
  'Cáceres', 'Cádiz', 'Castellón', 'Ciudad Real', 'Córdoba', 'A Coruña', 'Cuenca', 'Girona', 'Granada',
  'Guadalajara', 'Gipuzkoa', 'Huelva', 'Huesca', 'Jaén', 'León', 'Lleida', 'La Rioja', 'Lugo', 'Madrid',
  'Málaga', 'Murcia', 'Navarra', 'Ourense', 'Asturias', 'Palencia', 'Las Palmas', 'Pontevedra', 'Salamanca',
  'Santa Cruz de Tenerife', 'Cantabria', 'Segovia', 'Sevilla', 'Soria', 'Tarragona', 'Teruel', 'Toledo',
  'Valencia', 'Valladolid', 'Bizkaia', 'Zamora', 'Zaragoza', 'Ceuta', 'Melilla',
];
export function provinciaDeCp(cp: string): string {
  if (!/^\d{5}$/.test(cp)) return '';
  return PROVINCIAS[Number(cp.slice(0, 2))] ?? '';
}
