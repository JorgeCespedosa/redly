import { Component, computed, input, signal } from '@angular/core';
import { Equipo } from '../core/api.service';

const PALETA = ['#1d3557', '#7a1f2b', '#2d6a4f', '#5c4d7d', '#8a5a00', '#264653', '#6b2737', '#3d5a80', '#4a4e69', '#805d3b'];

/** Escudo del equipo (imagen de football-data.org) o, si no hay o no carga, un círculo con sus siglas. */
@Component({
  selector: 'app-escudo',
  template: `
    @if (imagen(); as src) {
      <img [src]="src" [width]="tamano()" [height]="tamano()" alt="" loading="lazy" decoding="async" (error)="fallo.set(true)" />
    } @else {
      <span class="siglas" [style.background]="color()" [style.width.px]="tamano()" [style.height.px]="tamano()"
        [style.font-size.px]="tamano() * 0.36" aria-hidden="true">{{ equipo().codigo.slice(0, 3) }}</span>
    }
  `,
  styles: `
    :host { display: inline-flex; flex: none; line-height: 0; }
    img { object-fit: contain; }
    .siglas { display: inline-flex; align-items: center; justify-content: center; border-radius: 50%; color: #fff;
      font-family: var(--marcador); font-weight: 800; letter-spacing: 0.02em; line-height: 1; }
  `,
})
export class Escudo {
  equipo = input.required<Equipo>();
  tamano = input(28);
  fallo = signal(false);

  imagen = computed(() => (this.fallo() ? null : this.equipo().escudo));
  color = computed(() => {
    const e = this.equipo();
    const semilla = e.id ?? [...e.nombre].reduce((s, c) => s + c.charCodeAt(0), 0);
    return PALETA[semilla % PALETA.length];
  });
}
