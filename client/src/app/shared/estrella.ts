import { Component, computed, inject, input } from '@angular/core';
import { Equipo } from '../core/api.service';
import { FavoritosService } from '../core/favoritos.service';

/** Botón de estrella para seguir (o dejar de seguir) a un equipo. */
@Component({
  selector: 'app-estrella',
  template: `
    <button type="button" class="estrella" [class.activa]="activa()" [class.clara]="clara()"
            [attr.aria-pressed]="activa()" [attr.aria-label]="(activa() ? 'Dejar de seguir a ' : 'Seguir a ') + equipo().nombre"
            [attr.title]="activa() ? 'Quitar de mis equipos' : 'Añadir a mis equipos'" (click)="alternar($event)">
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.2 1.1 6.1L12 17l-5.4 2.9 1.1-6.1-4.5-4.2 6.1-.8z" />
      </svg>
    </button>
  `,
  styles: `
    :host { display: inline-flex; }
    .estrella { min-height: 0; padding: 4px; border: 0; border-radius: 999px; background: none; color: var(--suave); line-height: 0; }
    .estrella:hover { background: rgba(127, 127, 127, 0.15); }
    .estrella.clara { color: rgba(255, 255, 255, 0.55); }
    svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linejoin: round; transition: transform 0.15s; }
    .estrella.activa { color: #f5b301; }
    .estrella.activa svg { fill: currentColor; }
    .estrella:active svg { transform: scale(0.85); }
  `,
})
export class Estrella {
  private favoritos = inject(FavoritosService);
  equipo = input.required<Equipo>();
  /** Sobre fondo oscuro (banda del marcador). */
  clara = input(false);
  activa = computed(() => this.favoritos.es(this.equipo().id));

  alternar(e: Event) {
    e.preventDefault();
    e.stopPropagation();
    this.favoritos.alternar(this.equipo());
  }
}
