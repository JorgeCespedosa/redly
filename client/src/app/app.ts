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
          <img src="logo.svg" alt="Redly" width="92" height="32" />
          <span class="lema">Fútbol en directo</span>
        </a>
        <nav class="menu" aria-label="Secciones">
          <a routerLink="/" routerLinkActive="activo" [routerLinkActiveOptions]="{ exact: true }">Partidos</a>
          <a routerLink="/clasificacion" routerLinkActive="activo">Clasificaciones</a>
        </nav>
      </div>
    </header>
    <main><router-outlet /></main>
    <footer class="pie">
      <div class="interior">
        <span>© Redly · Datos de partidos: FootApi</span>
        <app-pie-legal />
      </div>
    </footer>
  `,
  styles: `
    .cabecera { background: var(--papel); border-bottom: 1px solid var(--linea); position: sticky; top: 0; z-index: 10; }
    .interior { max-width: 960px; margin: 0 auto; padding: 0 16px; display: flex; align-items: center; gap: 8px 20px; flex-wrap: wrap; }
    .marca { display: flex; align-items: center; gap: 10px; text-decoration: none; padding: 10px 0; }
    .marca img { display: block; height: 28px; width: auto; }
    .lema { color: var(--suave); font-weight: 650; font-size: 0.9rem; padding-left: 10px; border-left: 1px solid var(--linea); }
    .menu { margin-left: auto; display: flex; gap: 4px; }
    .menu a { position: relative; padding: 18px 12px; text-decoration: none; font-weight: 700; color: var(--suave); }
    .menu a:hover { color: var(--tinta); }
    .menu a.activo { color: var(--tinta); }
    .menu a.activo::after { content: ''; position: absolute; left: 12px; right: 12px; bottom: 8px; height: 3px; border-radius: 2px; background: var(--rojo); }
    @media (max-width: 560px) {
      .lema { display: none; }
      .menu a { padding: 16px 8px; }
    }
    main { max-width: 960px; margin: 0 auto; padding: 20px 16px 48px; min-height: 70vh; }
    .pie { border-top: 1px solid var(--linea); color: var(--suave); font-size: 0.9rem; }
    .pie .interior { justify-content: space-between; padding: 20px 16px 28px; }
  `,
})
export class App {}
