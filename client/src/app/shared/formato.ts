import { PartidoResumen } from '../core/api.service';

const ZONA = 'Europe/Madrid';

/** Fecha de hoy en Madrid, AAAA-MM-DD. */
export const hoy = () => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA }).format(new Date());

/** Suma días a una fecha AAAA-MM-DD. */
export function sumarDias(fecha: string, dias: number): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

/** "2026-12-04" -> "jueves 4 de diciembre" */
export function fechaLarga(fecha: string): string {
  return new Date(`${fecha}T12:00:00Z`).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
}

/** Día (AAAA-MM-DD, España) de una marca de tiempo. */
export const diaDe = (ms: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: ZONA }).format(new Date(ms));

/** "Hoy", "Mañana", "Ayer" o "sáb 5 dic" para una fecha AAAA-MM-DD. */
export function etiquetaDia(fecha: string, hoyActual = hoy()): string {
  if (fecha === hoyActual) return 'Hoy';
  if (fecha === sumarDias(hoyActual, 1)) return 'Mañana';
  if (fecha === sumarDias(hoyActual, -1)) return 'Ayer';
  const d = new Date(`${fecha}T12:00:00Z`);
  const semana = d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  const mes = d.toLocaleDateString('es-ES', { month: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${semana} ${d.getUTCDate()} ${mes}`;
}

/** "2026-12-04" -> "jue 4" */
export function fechaCorta(fecha: string): string {
  const d = new Date(`${fecha}T12:00:00Z`);
  const dia = d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
  return `${dia} ${d.getUTCDate()}`;
}

/** Hora de inicio en Madrid: "21:00". */
export const hora = (ms: number | null) =>
  ms ? new Date(ms).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: ZONA }) : '';

/** "hace 2 min" a partir de una fecha ISO. */
export function hace(iso: string): string {
  const s = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'hace un momento';
  const m = Math.round(s / 60);
  if (m < 60) return `hace ${m} min`;
  return `a las ${new Date(iso).toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit', timeZone: ZONA })}`;
}

/**
 * Lo que se enseña en lugar de la hora: el minuto si se está jugando ("67'"), "Descanso",
 * "Final", "Aplazado"… o la hora de inicio si aún no ha empezado.
 */
export function marcadorEstado(p: PartidoResumen, ahora = Date.now()): { texto: string; vivo: boolean } {
  if (p.estado === 'inprogress') {
    if (p.codigoEstado === 31) return { texto: 'Descanso', vivo: true };
    if (p.codigoEstado === 32 || p.codigoEstado === 33 || p.codigoEstado === 34) return { texto: 'Prórroga', vivo: true };
    if (p.codigoEstado === 50) return { texto: 'Penaltis', vivo: true };
    if (p.inicioPeriodo) {
      const base = p.codigoEstado === 7 ? 45 : p.codigoEstado === 41 ? 90 : p.codigoEstado === 42 ? 105 : 0;
      const tope = base + (p.codigoEstado === 41 || p.codigoEstado === 42 ? 15 : 45);
      const min = base + Math.floor((ahora - p.inicioPeriodo) / 60000) + 1;
      return { texto: min > tope ? `${tope}+'` : `${Math.max(min, base + 1)}'`, vivo: true };
    }
    return { texto: 'En juego', vivo: true };
  }
  if (p.estado === 'finished') return { texto: 'Final', vivo: false };
  if (p.estado === 'postponed') return { texto: 'Aplazado', vivo: false };
  if (p.estado === 'canceled') return { texto: 'Suspendido', vivo: false };
  if (p.estado === 'interrupted') return { texto: 'Interrumpido', vivo: false };
  return { texto: hora(p.inicio), vivo: false };
}

/** Versión corta del estado para pantallas estrechas ("Descanso" -> "Desc."). */
export function estadoCorto(texto: string): string {
  return ({ Descanso: 'Desc.', Prórroga: 'Prór.', Penaltis: 'Pen.', Aplazado: 'Apl.', Suspendido: 'Susp.', Interrumpido: 'Int.', 'En juego': 'Vivo' } as Record<string, string>)[texto] ?? texto;
}

export const haEmpezado =(p: PartidoResumen) => p.estado !== 'notstarted' && p.golesLocal !== null;
