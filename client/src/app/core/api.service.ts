import { Injectable, inject } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';

export interface Equipo {
  id: number | null;
  nombre: string;
  nombreLargo: string;
  codigo: string;
  color: string | null;
  colorSecundario?: string | null;
  colorTexto: string | null;
}

export interface PartidoResumen {
  id: number;
  competicion: { id: number | null; nombre: string; pais: string };
  inicio: number | null;
  estado: string; // notstarted | inprogress | finished | postponed | canceled…
  codigoEstado: number | null;
  textoEstado: string;
  inicioPeriodo: number | null;
  local: Equipo;
  visitante: Equipo;
  golesLocal: number | null;
  golesVisitante: number | null;
  descansoLocal: number | null;
  descansoVisitante: number | null;
  jornada: number | null;
  estadio: string | null;
  arbitro: string | null;
}

interface Respuesta {
  actualizado: string;
  datosViejos: boolean;
}

export interface Jornada extends Respuesta {
  fecha: string;
  enVivo: boolean;
  total: number;
  competiciones: { competicion: PartidoResumen['competicion']; partidos: PartidoResumen[] }[];
}

export interface Incidencia {
  tipo: string;
  clase: string | null;
  minuto: number | null;
  añadido: number | null;
  local: boolean | null;
  jugador: string | null;
  asistencia: string | null;
  entra: string | null;
  sale: string | null;
  marcador: string | null;
  texto: string | null;
}

export interface FichaPartido extends Respuesta {
  partido: PartidoResumen;
  incidencias: Incidencia[];
}

export interface Estadisticas extends Respuesta {
  estadisticas: { nombre: string; local: string; visitante: string; valorLocal: number; valorVisitante: number }[];
}

export interface Jugador { nombre: string; dorsal: number | null; posicion: string; suplente: boolean; capitan: boolean }
export interface Alineaciones extends Respuesta {
  confirmadas: boolean;
  local: { formacion: string | null; titulares: Jugador[]; suplentes: Jugador[] };
  visitante: { formacion: string | null; titulares: Jugador[]; suplentes: Jugador[] };
}

export interface FilaClasificacion {
  posicion: number;
  equipo: Equipo;
  jugados: number;
  ganados: number;
  empatados: number;
  perdidos: number;
  favor: number;
  contra: number;
  puntos: number;
  zona: string | null;
}
export interface TablaClasificacion extends Respuesta {
  competicion: string;
  temporada: string;
  tablas: { nombre: string; filas: FilaClasificacion[] }[];
}

export interface FichaEquipo extends Respuesta {
  equipo: Equipo;
  racha: ('G' | 'E' | 'P')[];
  ultimos: PartidoResumen[];
  proximos: PartidoResumen[];
  tabla: { nombre: string; filas: FilaClasificacion[] } | null;
}

export const PAISES = [
  { clave: 'espana', nombre: 'España' },
  { clave: 'cyl', nombre: 'Castilla y León' },
  { clave: 'europa', nombre: 'Europa' },
  { clave: 'inglaterra', nombre: 'Inglaterra' },
  { clave: 'italia', nombre: 'Italia' },
  { clave: 'alemania', nombre: 'Alemania' },
  { clave: 'francia', nombre: 'Francia' },
];

export interface RondasCopa extends Respuesta {
  competicion: string;
  temporada: string;
  rondas: { indice: number; nombre: string }[];
  actual: number;
  ronda: number;
  enVivo: boolean;
  partidos: PartidoResumen[];
}

// copa: true = eliminatorias (se ve por rondas, no hay tabla).
export const COMPETICIONES: { clave: string; id: number; nombre: string; copa?: boolean }[] = [
  { clave: 'laliga', id: 8, nombre: 'LaLiga' },
  { clave: 'copa', id: 329, nombre: 'Copa del Rey', copa: true },
  { clave: 'champions', id: 7, nombre: 'Champions' },
  { clave: 'hypermotion', id: 54, nombre: 'Hypermotion' },
  { clave: 'premier', id: 17, nombre: 'Premier' },
  { clave: 'seriea', id: 23, nombre: 'Serie A' },
  { clave: 'bundesliga', id: 35, nombre: 'Bundesliga' },
  { clave: 'ligue1', id: 34, nombre: 'Ligue 1' },
];

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private get = <T>(url: string) => firstValueFrom(this.http.get<T>(url));

  partidos(fecha: string, pais: string) {
    return this.get<Jornada>(`/api/futbol/partidos?fecha=${fecha}&pais=${pais}`);
  }
  partido(id: number) {
    return this.get<FichaPartido>(`/api/futbol/partido/${id}`);
  }
  estadisticas(id: number, vivo: boolean) {
    return this.get<Estadisticas>(`/api/futbol/partido/${id}/estadisticas?vivo=${vivo ? 1 : 0}`);
  }
  alineaciones(id: number, vivo: boolean) {
    return this.get<Alineaciones>(`/api/futbol/partido/${id}/alineaciones?vivo=${vivo ? 1 : 0}`);
  }
  equipo(id: number) {
    return this.get<FichaEquipo>(`/api/futbol/equipo/${id}`);
  }
  tv(id: number) {
    return this.get<{ canales: { id: number | null; nombre: string }[] }>(`/api/futbol/partido/${id}/tv`);
  }
  clasificacion(comp: string) {
    return this.get<TablaClasificacion>(`/api/futbol/clasificacion/${comp}`);
  }
  copa(comp: string, ronda?: number) {
    return this.get<RondasCopa>(`/api/futbol/copa/${comp}${ronda != null ? `?ronda=${ronda}` : ''}`);
  }
}
