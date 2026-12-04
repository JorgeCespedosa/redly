import { Injectable, signal } from '@angular/core';

/** Una porra en la que estoy: su clave secreta y lo necesario para listarla. */
export interface Sesion {
  codigo: string;
  token: string;
  apodo: string;
  nombre: string;
  competicion: string;
}

const CLAVE = 'redly-porras';

/**
 * Las porras de este navegador. La clave de cada una solo vive aquí (el servidor guarda su hash):
 * si se borra, se puede recuperar con el enlace personal «usar en otro móvil».
 */
@Injectable({ providedIn: 'root' })
export class Sesiones {
  readonly lista = signal<Sesion[]>(this.leer());

  private leer(): Sesion[] {
    try {
      const datos = JSON.parse(localStorage.getItem(CLAVE) || '[]');
      return Array.isArray(datos) ? datos.filter((s) => s && typeof s.codigo === 'string' && typeof s.token === 'string') : [];
    } catch {
      return [];
    }
  }

  private escribir(lista: Sesion[]) {
    this.lista.set(lista);
    try {
      localStorage.setItem(CLAVE, JSON.stringify(lista));
    } catch {
      // Navegación privada o almacenamiento lleno: sigue funcionando mientras la pestaña esté abierta.
    }
  }

  token(codigo: string) {
    return this.lista().find((s) => s.codigo === codigo)?.token ?? null;
  }

  guardar(s: Sesion) {
    this.escribir([s, ...this.lista().filter((x) => x.codigo !== s.codigo)]);
  }

  /** Actualiza el nombre/apodo mostrado sin tocar la clave. */
  actualizar(codigo: string, cambios: Partial<Omit<Sesion, 'codigo' | 'token'>>) {
    this.escribir(this.lista().map((s) => (s.codigo === codigo ? { ...s, ...cambios } : s)));
  }

  olvidar(codigo: string) {
    this.escribir(this.lista().filter((s) => s.codigo !== codigo));
  }
}
