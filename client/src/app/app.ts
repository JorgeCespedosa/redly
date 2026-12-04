import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { PieLegal } from './shared/pie-legal';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PieLegal],
  template: `
    <header class="cabecera">
      <div class="interior">
        <a routerLink="/" class="marca" aria-label="Redly, inicio">
          <img src="logo-claro.svg" alt="Redly" width="86" height="30" />
        </a>
        <nav class="menu" aria-label="Secciones">
          <a routerLink="/" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: true }">Partidos</a>
          <a routerLink="/" [queryParams]="{ vivo: 1 }" class="en-vivo"><span class="largo">En directo</span><span class="corto">Directo</span></a>
          <a routerLink="/clasificacion" routerLinkActive="activo"><span class="largo">Clasificaciones</span><span class="corto">Tablas</span></a>
        </nav>
      </div>
    </header>
    <main><router-outlet /></main>
    <footer class="pie">
      <div class="interior">
        <img src="logo-claro.svg" alt="Redly" width="64" height="22" />
        <span>Fútbol en directo · Datos: FootApi</span>
        <app-pie-legal />
      </div>
    </footer>
  `,
  styles: `
    .cabecera { background: var(--noche); color: #fff; position: sticky; top: 0; z-index: 20; box-shadow: 0 1px 0 rgba(255, 255, 255, 0.06); }
    .interior { max-width: 1180px; margin: 0 auto; padding: 0 16px; display: flex; align-items: center; gap: 12px 28px; }
    .marca img { display: block; height: 28px; width: auto; }
    .menu { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; }
    .menu a { position: relative; padding: 18px 12px; text-decoration: none; color: #aab1bf; white-space: nowrap;
      font-family: var(--marcador); font-weight: 700; font-size: 1.08rem; text-transform: uppercase; letter-spacing: 0.04em; }
    .menu a:hover { color: #fff; }
    .menu a.activo { color: #fff; }
    .menu a.activo::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: var(--rojo); }
    .en-vivo { display: inline-flex; align-items: center; gap: 7px; }
    .en-vivo::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--rojo-claro); }
    .corto { display: none; }
    @media (max-width: 560px) {
      .interior { gap: 6px; padding: 0 10px; }
      .marca img { height: 22px; }
      .menu { margin-left: auto; }
      .menu a { padding: 16px 7px; font-size: 0.98rem; }
      .largo { display: none; }
      .corto { display: inline; }
    }
    main { max-width: 1180px; margin: 0 auto; padding: 18px 16px 40px; min-height: 70vh; }
    @media (max-width: 560px) { main { padding: 12px 10px 32px; } }
    .pie { background: var(--noche); color: #aab1bf; font-size: 0.88rem; }
    .pie .interior { flex-wrap: wrap; padding: 22px 16px 30px; }
    .pie img { height: 20px; width: auto; }
    .pie app-pie-legal { margin-left: auto; }
    @media (max-width: 560px) { .pie app-pie-legal { margin-left: 0; width: 100%; } }
  `,
})
export class App {}
