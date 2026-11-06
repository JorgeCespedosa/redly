import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../core/auth.service';

export const EMAIL_VENTAS = 'contacto@redly.es';
export const MAILTO_VENTAS =
  `mailto:${EMAIL_VENTAS}?subject=${encodeURIComponent('Quiero información sobre Redly')}` +
  `&body=${encodeURIComponent('Hola,\n\nMe interesa Redly para mi empresa.\n\nEmpresa:\nPedidos al día (aprox.):\nTeléfono:\n\nGracias.')}`;

/** Cabecera de la web pública: logo a la izquierda y, a la derecha, ventas · escanear · iniciar sesión. */
@Component({
  selector: 'app-cabecera-publica',
  imports: [RouterLink],
  template: `
    <header class="cabecera">
      <div class="interior">
        <a routerLink="/" class="marca" aria-label="Redly, inicio"><img src="logo.svg" alt="Redly" width="92" height="32" /></a>
        <nav class="botones" aria-label="Acciones">
          <a class="boton ventas" [href]="mailtoVentas">
            <span class="largo">Contactar con ventas</span><span class="corto">Ventas</span>
          </a>
          <a class="boton" routerLink="/seguimiento" [queryParams]="{ camara: 1 }">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
              <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M11 8v8M14 8v8M17 8v8"/>
            </svg>
            Escanear
          </a>
          @if (auth.conectado()) {
            <a class="boton principal" routerLink="/pedidos">Ir a la app</a>
          } @else {
            <a class="boton principal" routerLink="/entrar"><span class="largo">Iniciar sesión</span><span class="corto">Entrar</span></a>
          }
        </nav>
      </div>
    </header>
  `,
  styles: `
    .cabecera { background: rgba(247, 243, 236, 0.92); backdrop-filter: blur(8px); border-bottom: 1px solid var(--linea);
      position: sticky; top: 0; z-index: 20; }
    .interior { max-width: 1120px; margin: 0 auto; padding: 10px 20px; display: flex; align-items: center; gap: 12px; }
    .marca img { display: block; height: 30px; width: auto; }
    .botones { margin-left: auto; display: flex; gap: 8px; align-items: center; }
    .boton { min-height: 44px; padding: 0 16px; font-size: 0.95rem; }
    .ventas { border-color: transparent; background: transparent; }
    .ventas:hover { background: var(--hover); }
    .corto { display: none; }
    @media (max-width: 640px) {
      .interior { padding: 8px 12px; gap: 6px; }
      .marca img { height: 26px; }
      .botones { gap: 4px; }
      .boton { padding: 0 10px; font-size: 0.88rem; min-height: 42px; }
      .largo { display: none; }
      .corto { display: inline; }
    }
    @media (max-width: 360px) { .boton svg { display: none; } }
  `,
})
export class CabeceraPublica {
  protected auth = inject(AuthService);
  protected mailtoVentas = MAILTO_VENTAS;
}
