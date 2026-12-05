import { Injectable, computed, signal } from '@angular/core';
import { Equipo } from './api.service';

const CLAVE = 'redly-favoritos';

export interface EquipoFavorito { id: number; nombre: string }

/**
 * Equipos favoritos del visitante. Se guardan en este navegador (localStorage), sin cuentas:
 * sus partidos salen arriba en la portada y sus filas se marcan en las clasificaciones.
 */
@Injectable({ providedIn: 'root' })
export class FavoritosService {
  readonly lista = signal<EquipoFavorito[]>(this.leer());
  readonly ids = computed(() => new Set(this.lista().map((e) => e.id)));

  es(id: number | null | undefined): boolean {
    return id != null && this.ids().has(id);
  }

  alternar(equipo: Equipo) {
    if (equipo.id == null) return;
    const actual = this.lista();
    const nueva = this.es(equipo.id)
      ? actual.filter((e) => e.id !== equipo.id)
      : [...actual, { id: equipo.id, nombre: equipo.nombre }];
    this.lista.set(nueva);
    try { localStorage.setItem(CLAVE, JSON.stringify(nueva)); } catch { /* modo privado: solo dura esta visita */ }
  }

  private leer(): EquipoFavorito[] {
    try {
      const datos = JSON.parse(localStorage.getItem(CLAVE) || '[]');
      return Array.isArray(datos) ? datos.filter((e) => typeof e?.id === 'number' && typeof e?.nombre === 'string') : [];
    } catch {
      return [];
    }
  }
}
