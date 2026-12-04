import { Component, computed, input, signal } from '@angular/core';
import { Equipo } from '../core/api.service';

// FootApi devuelve este azul cuando no conoce los colores del equipo.
const COLOR_POR_DEFECTO = '#374df5';
// Paleta para esos equipos: siempre el mismo color para el mismo equipo.
const PALETA = ['#1d3557', '#7a1f2b', '#2d6a4f', '#5c4d7d', '#8a5a00', '#264653', '#6b2737', '#3d5a80', '#4a4e69', '#805d3b'];

const valido = (c?: string | null) => !!c && /^#[0-9a-f]{6}$/i.test(c) && c.toLowerCase() !== COLOR_POR_DEFECTO;

function luminancia(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
}

/** Color principal con el que se pinta un equipo (escudo, barras, dorsales en el campo). */
export function colorEquipo(e: Equipo): string {
  if (valido(e.color)) return e.color!;
  const semilla = e.id ?? [...e.nombre].reduce((s, c) => s + c.charCodeAt(0), 0);
  return PALETA[semilla % PALETA.length];
}

/** Texto legible (oscuro o blanco) sobre un color. */
export const textoSobre = (hex: string) => (luminancia(hex) > 0.6 ? '#12151c' : '#ffffff');
export const esClaro = (hex: string) => luminancia(hex) > 0.85;

let contador = 0;

/**
 * Escudo de un equipo: la imagen real (/api/escudo/:id) y, si no hay o no carga,
 * una forma de escudo con sus dos colores y sus siglas.
 */
@Component({
  selector: 'app-escudo',
  template: `
    @if (imagen(); as src) {
      <img [src]="src" [width]="alto()" [height]="alto()" alt="" loading="lazy" decoding="async" (error)="fallido.set(equipo().id)" />
    } @else {
    <svg [attr.width]="tam()" [attr.height]="tam() * 1.15" viewBox="0 0 40 46" aria-hidden="true">
      <defs><clipPath [attr.id]="clip"><path [attr.d]="forma" /></clipPath></defs>
      <path [attr.d]="forma" [attr.fill]="principal()" />
      @if (secundario(); as s) {
        <rect x="0" y="35" width="40" height="11" [attr.fill]="s" [attr.clip-path]="'url(#' + clip + ')'" />
      }
      <path [attr.d]="forma" fill="none" [attr.stroke]="borde()" stroke-width="1.4" />
      <text x="20" y="25" text-anchor="middle" [attr.fill]="texto()" [attr.font-size]="siglas().length > 2 ? 12.5 : 15">{{ siglas() }}</text>
    </svg>
    }
  `,
  styles: `
    :host { display: inline-flex; flex: none; line-height: 0; }
    img { object-fit: contain; }
    text { font-family: var(--marcador); font-weight: 800; letter-spacing: 0.02em; }
  `,
})
export class Escudo {
  equipo = input.required<Equipo>();
  /** Alto en píxeles del escudo (ancho = alto / 1,15). */
  tamano = input(26);
  /** Compatibilidad: escudo grande para la ficha del partido. */
  grande = input(false);

  readonly forma = 'M20 1.5 L37.5 6.5 V22 C37.5 33.5 30 40.5 20 44.5 C10 40.5 2.5 33.5 2.5 22 V6.5 Z';
  readonly clip = `escudo-${++contador}`;

  alto = computed(() => (this.grande() ? 64 : this.tamano()));
  tam = computed(() => this.alto() / 1.15);
  // Equipo cuya imagen no ha cargado: para ese se dibuja el escudo de colores.
  fallido = signal<number | null>(null);
  imagen = computed(() => {
    const id = this.equipo().id;
    return id != null && id !== this.fallido() ? `/api/escudo/${id}` : null;
  });
  principal = computed(() => colorEquipo(this.equipo()));
  secundario = computed(() => {
    const s = this.equipo().colorSecundario;
    return valido(s) && s!.toLowerCase() !== this.principal().toLowerCase() ? s! : null;
  });
  // Borde visible si el escudo es muy claro (p. ej. blanco).
  borde = computed(() => (luminancia(this.principal()) > 0.85 ? '#c9ced6' : 'rgba(0,0,0,0.15)'));
  texto = computed(() => textoSobre(this.principal()));
  siglas = computed(() => (this.equipo().codigo || this.equipo().nombre).slice(0, 3).toUpperCase());
}
