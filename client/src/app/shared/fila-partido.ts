import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PartidoResumen } from '../core/api.service';
import { estadoCorto, haEmpezado, marcadorEstado } from './formato';
import { Escudo } from './escudo';

/** Una fila de partido: estado/minuto · local · marcador · visitante. Lleva a la ficha. */
@Component({
  selector: 'app-fila-partido',
  imports: [RouterLink, Escudo],
  template: `
    <a class="fila" [routerLink]="['/partido', p().id]" [attr.aria-label]="etiqueta()">
      <span class="estado-partido" [class.vivo]="estado().vivo">
        @if (estado().vivo) { <span class="punto" aria-hidden="true"></span> }
        <span class="largo">{{ estado().texto }}</span><span class="corto" aria-hidden="true">{{ corto() }}</span>
      </span>
      <span class="equipo local" [class.gana]="gana() === 'local'">
        <span class="nombre">{{ p().local.nombre }}</span>
        <app-escudo [equipo]="p().local" />
      </span>
      <span class="resultado" [class.vivo]="estado().vivo">
        @if (empezado()) { {{ p().golesLocal }}<span class="guion">-</span>{{ p().golesVisitante }} }
        @else { <span class="vs">vs</span> }
      </span>
      <span class="equipo visitante" [class.gana]="gana() === 'visitante'">
        <app-escudo [equipo]="p().visitante" />
        <span class="nombre">{{ p().visitante.nombre }}</span>
      </span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .fila { display: grid; grid-template-columns: 64px 1fr auto 1fr; align-items: center; gap: 10px; padding: 12px 14px;
      color: inherit; text-decoration: none; border-top: 1px solid var(--linea); }
    .fila:hover { background: var(--hover); }
    .estado-partido { font-size: 0.85rem; font-weight: 700; color: var(--suave); display: inline-flex; align-items: center; gap: 6px; font-variant-numeric: tabular-nums; }
    .estado-partido.vivo { color: var(--rojo); }
    .punto { width: 7px; height: 7px; border-radius: 50%; background: var(--rojo); animation: latido 1.4s ease-in-out infinite; }
    @keyframes latido { 50% { opacity: 0.25; } }
    @media (prefers-reduced-motion: reduce) { .punto { animation: none; } }
    .equipo { display: flex; align-items: center; gap: 10px; min-width: 0; font-weight: 600; }
    .equipo.local { justify-content: flex-end; text-align: right; }
    .equipo.gana .nombre { font-weight: 800; }
    .nombre { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .resultado { min-width: 64px; text-align: center; font-size: 1.15rem; font-weight: 800; font-variant-numeric: tabular-nums;
      background: var(--hover); border-radius: 8px; padding: 4px 8px; }
    .resultado.vivo { background: var(--error-fondo); color: var(--rojo); }
    .guion { margin: 0 4px; color: var(--suave); font-weight: 600; }
    .vs { font-size: 0.85rem; color: var(--suave); font-weight: 650; }
    .corto { display: none; }
    @media (max-width: 520px) {
      .fila { grid-template-columns: 50px 1fr auto 1fr; gap: 6px; padding: 12px 10px; }
      .equipo { gap: 6px; font-size: 0.92rem; }
      /* En el móvil los nombres pasan a dos líneas en vez de cortarse */
      .nombre { white-space: normal; hyphens: auto; -webkit-hyphens: auto; line-height: 1.15;
        display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
      .resultado { min-width: 50px; font-size: 1.05rem; padding: 4px 6px; }
      .largo { display: none; }
      .corto { display: inline; }
    }
    @media (max-width: 380px) {
      .equipo app-escudo { display: none; }
      .equipo { font-size: 0.85rem; }
      .fila { grid-template-columns: 44px 1fr auto 1fr; }
    }
  `,
})
export class FilaPartido {
  p = input.required<PartidoResumen>();
  /** Marca de tiempo actual (la pasa la lista y la actualiza cada 30 s para que el minuto avance). */
  ahora = input(Date.now());

  estado = computed(() => marcadorEstado(this.p(), this.ahora()));
  corto = computed(() => estadoCorto(this.estado().texto));
  empezado = computed(() => haEmpezado(this.p()));
  gana = computed(() => {
    const p = this.p();
    if (p.estado !== 'finished' || p.golesLocal === null || p.golesVisitante === null) return null;
    return p.golesLocal > p.golesVisitante ? 'local' : p.golesLocal < p.golesVisitante ? 'visitante' : null;
  });
  etiqueta = computed(() => {
    const p = this.p();
    const marcador = this.empezado() ? `${p.golesLocal} a ${p.golesVisitante}` : this.estado().texto;
    return `${p.local.nombreLargo} contra ${p.visitante.nombreLargo}, ${marcador}`;
  });
}
