import { Component, inject } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { AuthService } from './core/auth.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    @if (auth.conectado()) {
      <nav class="menu no-imprimir">
        <a routerLink="/pedidos/nuevo" routerLinkActive="activo" class="nuevo">+ Nuevo</a>
        <a routerLink="/pedidos" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: true }">Pedidos</a>
        <a routerLink="/entregas" routerLinkActive="activo">Entregas</a>
        <a routerLink="/incidencias" routerLinkActive="activo">Incidencias</a>
        <button type="button" class="salir" (click)="auth.salir()">Salir</button>
      </nav>
    }
    <main><router-outlet /></main>
  `,
  styles: `
    .menu { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; padding: 8px 10px;
      background: var(--oscuro); position: sticky; top: 0; z-index: 10; }
    .menu a { color: #fff; text-decoration: none; padding: 10px 12px; border-radius: 8px; font-weight: 600; }
    .menu a.activo { background: rgba(255, 255, 255, 0.2); }
    .menu a.nuevo { background: var(--verde); }
    .salir { margin-left: auto; background: transparent; color: #ddd; border: 1px solid #777;
      min-height: 44px; padding: 0 12px; font-size: 16px; }
    main { padding: 16px; max-width: 900px; margin: 0 auto; }
    @media print { main { padding: 0; max-width: none; margin: 0; } }
  `,
})
export class App {
  protected auth = inject(AuthService);
}
