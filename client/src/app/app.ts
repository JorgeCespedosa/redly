import { Component, computed, inject } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, map } from 'rxjs';
import { AuthService } from './core/auth.service';
import { esRutaPublica } from './app.routes';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (enLaApp()) {
      <header class="cabecera no-imprimir">
        <div class="interior">
          <a routerLink="/pedidos" class="marca" aria-label="Redly, ir a pedidos">
            <img src="logo.svg" alt="Redly" width="92" height="32" />
          </a>
          <nav class="menu" aria-label="Secciones">
            <a routerLink="/pedidos" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: true }">Pedidos</a>
            <a routerLink="/entregas" routerLinkActive="activo">Entregas</a>
            <a routerLink="/incidencias" routerLinkActive="activo">Incidencias</a>
          </nav>
          <a routerLink="/pedidos/nuevo" class="boton principal nuevo">+ Nuevo pedido</a>
          <button type="button" class="boton-texto salir" (click)="auth.salir()">Salir</button>
        </div>
      </header>
    }
    @if (enLaApp()) {
      <main><router-outlet /></main>
    } @else {
      <router-outlet />
    }
  `,
  styles: `
    .cabecera { background: var(--papel); border-bottom: 1px solid var(--linea); position: sticky; top: 0; z-index: 10; }
    .interior { max-width: 960px; margin: 0 auto; padding: 8px 16px; display: flex; align-items: center; gap: 8px 18px; flex-wrap: wrap; }
    .marca { display: flex; align-items: center; }
    .marca img { display: block; height: 30px; width: auto; }
    .menu { display: flex; gap: 4px; }
    .menu a { position: relative; padding: 12px 10px; text-decoration: none; font-weight: 650; color: var(--suave); }
    .menu a:hover { color: var(--tinta); }
    .menu a.activo { color: var(--tinta); }
    .menu a.activo::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: 4px; height: 3px; border-radius: 2px; background: var(--rojo); }
    .nuevo { margin-left: auto; min-height: 46px; }
    @media (max-width: 640px) {
      .interior { padding: 6px 12px 0; gap: 0 8px; }
      .salir { margin-left: auto; }
      .nuevo { order: 2; margin: 0 0 0 auto; min-height: 42px; padding: 0 14px; }
      .salir { order: 3; margin: 0; }
      .menu { order: 4; width: 100%; justify-content: space-between; }
      .menu a { flex: 1; text-align: center; }
    }
    main { padding: 20px 16px 48px; max-width: 960px; margin: 0 auto; }
    @media print { main { padding: 0; max-width: none; margin: 0; } }
  `,
})
export class App {
  protected auth = inject(AuthService);
  private router = inject(Router);
  private url = toSignal(
    this.router.events.pipe(filter((e) => e instanceof NavigationEnd), map(() => this.router.url)),
    { initialValue: this.router.url },
  );
  // La cabecera de la app solo dentro de la app; la web pública (landing, seguimiento, entrar) lleva la suya.
  protected enLaApp = computed(() => this.auth.conectado() && !esRutaPublica(this.url()));
}
