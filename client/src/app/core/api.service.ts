import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Sesiones } from './sesiones';

export interface Equipo {
  id: number | null;
  nombre: string;
  codigo: string;
  escudo: string | null;
}

export interface Competicion {
  codigo: string;
  nombre: string;
}

export interface Grupo {
  codigo: string;
  nombre: string;
  competicion: Competicion;
}

export interface Alta {
  grupo: Grupo;
  miembro: { id: string; apodo: string };
  token: string;
}

export interface InfoGrupo {
  grupo: Grupo;
  personas: number;
  yo: { id: string; apodo: string } | null;
}

export interface Pronostico {
  local: number;
  visitante: number;
  puntos: number | null;
}

export interface PartidoPorra {
  id: number;
  inicio: number | null;
  estado: 'pendiente' | 'jugando' | 'terminado' | 'aplazado' | 'cancelado';
  ronda: string;
  nombreRonda: string;
  local: Equipo;
  visitante: Equipo;
  goles: { local: number | null; visitante: number | null };
  bloqueado: boolean;
  mio: Pronostico | null;
  otros: (Pronostico & { apodo: string })[];
  pronosticados: number;
}

export interface Ronda {
  rondas: { clave: string; nombre: string }[];
  ronda: string;
  actual: string;
  personas: number;
  partidos: PartidoPorra[];
  actualizado: string;
}

export interface FilaRanking {
  id: string;
  apodo: string;
  puntos: number;
  exactos: number;
  signos: number;
  jugados: number;
  posicion: number;
  yo: boolean;
}

export interface Ranking {
  grupo: Grupo;
  filas: FilaRanking[];
  reglas: { exacto: number; signo: number };
}

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);
  private sesiones = inject(Sesiones);

  private opciones(codigo: string) {
    const token = this.sesiones.token(codigo);
    return token ? { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) } : {};
  }

  competiciones() {
    return firstValueFrom(this.http.get<Competicion[]>('/api/porra/competiciones'));
  }
  crearGrupo(datos: { nombre: string; competicion: string; apodo: string }) {
    return firstValueFrom(this.http.post<Alta>('/api/porra/grupos', datos));
  }
  grupo(codigo: string) {
    return firstValueFrom(this.http.get<InfoGrupo>(`/api/porra/grupos/${codigo}`, this.opciones(codigo)));
  }
  unirse(codigo: string, apodo: string) {
    return firstValueFrom(this.http.post<Alta>(`/api/porra/grupos/${codigo}/unirse`, { apodo }));
  }
  ronda(codigo: string, ronda?: string) {
    const q = ronda ? `?r=${encodeURIComponent(ronda)}` : '';
    return firstValueFrom(this.http.get<Ronda>(`/api/porra/grupos/${codigo}/ronda${q}`, this.opciones(codigo)));
  }
  pronosticar(codigo: string, partido: number, local: number, visitante: number) {
    return firstValueFrom(this.http.put<{ ok: boolean }>(
      `/api/porra/grupos/${codigo}/pronosticos`, { partido, local, visitante }, this.opciones(codigo)));
  }
  clasificacion(codigo: string) {
    return firstValueFrom(this.http.get<Ranking>(`/api/porra/grupos/${codigo}/clasificacion`, this.opciones(codigo)));
  }
}
