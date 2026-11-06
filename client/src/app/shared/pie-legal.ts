import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/** Enlaces legales para el pie de las páginas públicas. */
@Component({
  selector: 'app-pie-legal',
  imports: [RouterLink],
  template: `
    <nav class="legal" aria-label="Información legal">
      <a routerLink="/aviso-legal">Aviso legal</a>
      <a routerLink="/privacidad">Privacidad</a>
      <a routerLink="/cookies">Cookies</a>
    </nav>
  `,
  styles: `
    .legal { display: flex; gap: 18px; flex-wrap: wrap; font-size: 0.9rem; }
    .legal a { color: var(--suave); }
    .legal a:hover { color: var(--tinta); }
  `,
})
export class PieLegal {}
