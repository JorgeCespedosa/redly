import { Component, computed, input } from '@angular/core';

// Color y siglas de cada competición (ids de FootApi/SofaScore).
const COMPETICIONES: Record<number, { color: string; siglas: string }> = {
  8: { color: '#ff4b44', siglas: 'LL' }, // LaLiga
  54: { color: '#6c2bd9', siglas: 'L2' }, // LaLiga 2 / Hypermotion
  329: { color: '#a8851f', siglas: 'CR' }, // Copa del Rey
  213: { color: '#a8851f', siglas: 'SC' }, // Supercopa
  7: { color: '#0b1d4f', siglas: 'UCL' }, // Champions
  679: { color: '#f26a1b', siglas: 'UEL' }, // Europa League
  17015: { color: '#16a05a', siglas: 'UECL' }, // Conference League
  17: { color: '#3d195b', siglas: 'PL' }, // Premier League
  23: { color: '#024494', siglas: 'SA' }, // Serie A
  35: { color: '#d20515', siglas: 'BL' }, // Bundesliga
  34: { color: '#091c3e', siglas: 'L1' }, // Ligue 1
  17073: { color: '#c8102e', siglas: '1RF' }, // Primera Federación
};

/** Insignia de competición: cuadrado redondeado con su color y sus siglas. */
@Component({
  selector: 'app-insignia',
  template: `<span class="insignia" [style.background]="datos().color" aria-hidden="true">{{ datos().siglas }}</span>`,
  styles: `
    :host { display: inline-flex; flex: none; }
    .insignia { min-width: 26px; height: 26px; padding: 0 4px; border-radius: 7px; display: inline-flex; align-items: center; justify-content: center;
      color: #fff; font-family: var(--marcador); font-weight: 800; font-size: 0.78rem; letter-spacing: 0.02em; }
  `,
})
export class Insignia {
  id = input<number | null>(null);
  nombre = input('');
  datos = computed(() => {
    const c = this.id() != null ? COMPETICIONES[this.id()!] : undefined;
    if (c) return c;
    const palabras = this.nombre().replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
    const siglas = palabras.slice(0, 2).map((p) => p[0]).join('').toUpperCase() || '?';
    return { color: '#5b6472', siglas };
  });
}
