import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PartidoResumen } from '../core/api.service';
import { haEmpezado, marcadorEstado } from './formato';
import { Escudo } from './escudo';

/**
 * Fila de partido estilo marcador: estado/minuto a la izquierda y los dos equipos
 * uno encima del otro, cada uno con su resultado. Lleva a la ficha del partido.
 */
@Component({
  selector: 'app-fila-partido',
  imports: [RouterLink, Escudo],
  template: `
    <a class="fila" [class.vivo]="estado().vivo" [routerLink]="['/partido', p().id]" [attr.aria-label]="etiqueta()">
      <span class="estado num" [class.directo]="estado().vivo">{{ estado().texto }}</span>
      <span class="equipos">
        <span class="equipo" [class.pierde]="gana() === 'visitante'">
          <app-escudo [equipo]="p().local" [tamano]="22" />
          <span class="nombre">{{ p().local.nombre }}</span>
          <span class="goles num">{{ empezado() ? p().golesLocal : '' }}</span>
        </span>
        <span class="equipo" [class.pierde]="gana() === 'local'">
          <app-escudo [equipo]="p().visitante" [tamano]="22" />
          <span class="nombre">{{ p().visitante.nombre }}</span>
          <span class="goles num">{{ empezado() ? p().golesVisitante : '' }}</span>
        </span>
      </span>
      <span class="flecha" aria-hidden="true">›</span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .fila { position: relative; display: grid; grid-template-columns: 56px 1fr 14px; align-items: center; gap: 10px;
      padding: 10px 12px 10px 14px; color: inherit; text-decoration: none; border-top: 1px solid var(--linea); }
    .fila:hover { background: var(--hover); }
    .fila.vivo::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--rojo); }
    .estado { font-size: 1.05rem; font-weight: 700; color: var(--suave); text-align: center; line-height: 1.1; }
    .estado.directo { justify-content: center; font-weight: 800; color: var(--rojo); }
    .equipos { display: grid; gap: 6px; min-width: 0; }
    .equipo { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 10px; min-width: 0; }
    .nombre { font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .goles { min-width: 22px; text-align: right; font-size: 1.3rem; font-weight: 800; line-height: 1; }
    .vivo .goles { color: var(--rojo); }
    .pierde .nombre, .pierde .goles { color: var(--suave); font-weight: 500; }
    .flecha { color: var(--borde); font-size: 1.4rem; }
    @media (max-width: 420px) {
      .fila { grid-template-columns: 48px 1fr 10px; gap: 8px; padding: 10px 8px 10px 10px; }
      .estado { font-size: 0.98rem; }
    }
  `,
})
export class FilaPartido {
  p = input.required<PartidoResumen>();
  /** Marca de tiempo actual (la lista la actualiza cada 30 s para que el minuto avance). */
  ahora = input(Date.now());

  estado = computed(() => {
    const e = marcadorEstado(this.p(), this.ahora());
    const cortos: Record<string, string> = { Descanso: 'Desc.', Prórroga: 'Prór.', Penaltis: 'Pen.', Aplazado: 'Apl.', Suspendido: 'Susp.', Interrumpido: 'Int.' };
    return { ...e, texto: cortos[e.texto] ?? e.texto };
  });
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
