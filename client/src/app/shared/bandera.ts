import { Component, input } from '@angular/core';

/** Bandera pequeña (SVG propio, sin imágenes externas) para el selector de país. */
@Component({
  selector: 'app-bandera',
  template: `
    <svg width="20" height="14" viewBox="0 0 30 20" aria-hidden="true">
      @switch (pais()) {
        @case ('espana') { <rect width="30" height="20" fill="#c60b1e"/><rect y="5" width="30" height="10" fill="#ffc400"/> }
        @case ('cyl') { <rect width="30" height="20" fill="#fff"/><rect width="15" height="10" fill="#9b1c31"/><rect x="15" y="10" width="15" height="10" fill="#9b1c31"/><rect x="5" y="2.5" width="5" height="5" fill="#f2c200"/><rect x="20" y="12.5" width="5" height="5" fill="#f2c200"/> }
        @case ('europa') {
          <rect width="30" height="20" fill="#003399"/>
          @for (a of estrellas; track $index) { <circle [attr.cx]="15 + 6 * a[0]" [attr.cy]="10 + 6 * a[1]" r="0.9" fill="#ffcc00"/> }
        }
        @case ('inglaterra') { <rect width="30" height="20" fill="#fff"/><rect x="12.5" width="5" height="20" fill="#ce1124"/><rect y="7.5" width="30" height="5" fill="#ce1124"/> }
        @case ('italia') { <rect width="10" height="20" fill="#009246"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ce2b37"/> }
        @case ('alemania') { <rect width="30" height="7" fill="#000"/><rect y="6.6" width="30" height="7" fill="#dd0000"/><rect y="13.3" width="30" height="6.7" fill="#ffce00"/> }
        @case ('francia') { <rect width="10" height="20" fill="#002395"/><rect x="10" width="10" height="20" fill="#fff"/><rect x="20" width="10" height="20" fill="#ed2939"/> }
      }
      <rect width="30" height="20" fill="none" stroke="rgba(0,0,0,0.15)"/>
    </svg>
  `,
  styles: `:host { display: inline-flex; line-height: 0; } svg { border-radius: 2px; }`,
})
export class Bandera {
  pais = input.required<string>();
  // Doce estrellas en círculo para la bandera europea.
  readonly estrellas = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);
}
