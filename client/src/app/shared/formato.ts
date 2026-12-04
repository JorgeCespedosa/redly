const ZONA = 'Europe/Madrid';

/** Hora de inicio en Madrid: "21:00". */
export const hora = (ms: number | null) =>
  ms ? new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: ZONA }) : '';

/** "sáb 6 dic" */
export function diaCorto(ms: number | null): string {
  if (!ms) return 'Fecha por confirmar';
  const d = new Date(ms);
  const semana = d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: ZONA }).replace('.', '');
  const mes = d.toLocaleDateString('es-ES', { month: 'short', timeZone: ZONA }).replace('.', '');
  const dia = d.toLocaleDateString('es-ES', { day: 'numeric', timeZone: ZONA });
  return `${semana} ${dia} ${mes}`;
}

/** "hace 2 min" a partir de una fecha ISO. */
export function hace(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'hace un momento';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  const h = Math.round(m / 60);
  if (h < 24) return `hace ${h} h`;
  return `el ${diaCorto(new Date(iso).getTime())}`;
}
