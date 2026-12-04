import { Component, computed, input } from '@angular/core';
import { Equipo } from '../core/api.service';

// Texto legible (negro o blanco) sobre el color del equipo.
function textoSobre(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#fff';
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return (0.299 * r + 0.587 * g + 0.114 * b) / 255 > 0.6 ? '#141414' : '#ffffff';
}

/**
 * Escudo del equipo: un círculo con su color y sus siglas.
 * (Las imágenes de los escudos gastarían una consulta de la API cada una.)
 */
@Component({
  selector: 'app-escudo',
  template: `<span class="escudo" [class.grande]="grande()" [style.background]="fondo()" [style.color]="texto()" aria-hidden="true">{{ siglas() }}</span>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    .escudo { width: 30px; height: 30px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center;
      font-size: 0.62rem; font-weight: 800; letter-spacing: 0.02em; box-shadow: inset 0 0 0 1px rgba(20, 20, 20, 0.12); }
    .escudo.grande { width: 64px; height: 64px; font-size: 1.05rem; }
  `,
})
export class Escudo {
  equipo = input.required<Equipo>();
  grande = input(false);
  fondo = computed(() => this.equipo().color || '#e4ded3');
  texto = computed(() => (this.equipo().color ? textoSobre(this.equipo().color!) : '#141414'));
  siglas = computed(() => (this.equipo().codigo || this.equipo().nombre).slice(0, 3).toUpperCase());
}
