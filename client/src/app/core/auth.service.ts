import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';

const CLAVE = 'pedidos.sesion';

interface Sesion {
  token: string;
  nombre: string;
}

function leerSesion(): Sesion | null {
  try {
    const s = JSON.parse(localStorage.getItem(CLAVE) || 'null');
    return s?.token ? s : null;
  } catch {
    return null;
  }
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private http = inject(HttpClient);
  private router = inject(Router);
  private sesion = signal<Sesion | null>(leerSesion());

  readonly conectado = computed(() => !!this.sesion());
  readonly nombre = computed(() => this.sesion()?.nombre ?? '');
  get token() {
    return this.sesion()?.token ?? null;
  }

  async entrar(usuario: string, password: string) {
    const s = await firstValueFrom(this.http.post<Sesion>('/api/auth/login', { usuario, password }));
    localStorage.setItem(CLAVE, JSON.stringify(s));
    this.sesion.set(s);
  }

  salir() {
    localStorage.removeItem(CLAVE);
    this.sesion.set(null);
    this.router.navigate(['/entrar']);
  }
}
