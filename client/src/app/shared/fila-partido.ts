import { Component, OnDestroy, computed, effect, inject, input, signal } from '@angular/core';
import { FavoritosService } from '../core/favoritos.service';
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
    <a class="fila" [class.vivo]="estado().vivo" [class.gol]="gol()" [routerLink]="['/partido', p().id]" [attr.aria-label]="etiqueta()">
      <span class="estado num" [class.directo]="estado().vivo">{{ estado().texto }}</span>
      <span class="equipos">
        <span class="equipo" [class.pierde]="gana() === 'visitante'">
          <app-escudo [equipo]="p().local" [tamano]="20" />
          <span class="nombre">{{ p().local.nombre }}@if (fav(p().local.id)) { <span class="fav" aria-label="(favorito)">★</span> }</span>
          <span class="goles num" [class.cambio]="gol() === 'local'">{{ empezado() ? p().golesLocal : '' }}</span>
        </span>
        <span class="equipo" [class.pierde]="gana() === 'local'">
          <app-escudo [equipo]="p().visitante" [tamano]="20" />
          <span class="nombre">{{ p().visitante.nombre }}@if (fav(p().visitante.id)) { <span class="fav" aria-label="(favorito)">★</span> }</span>
          <span class="goles num" [class.cambio]="gol() === 'visitante'">{{ empezado() ? p().golesVisitante : '' }}</span>
        </span>
      </span>
      <span class="flecha" aria-hidden="true">›</span>
    </a>
  `,
  styles: `
    :host { display: block; }
    .fila { position: relative; display: grid; grid-template-columns: 52px 1fr 14px; align-items: center; gap: 10px;
      padding: 8px 12px 8px 14px; color: inherit; text-decoration: none; border-top: 1px solid var(--linea); }
    .fila:hover { background: var(--hover); }
    .fila.vivo::before { content: ''; position: absolute; left: 0; top: 8px; bottom: 8px; width: 3px; border-radius: 0 3px 3px 0; background: var(--rojo); }
    .estado { font-size: 0.98rem; font-weight: 700; color: var(--suave); text-align: center; line-height: 1.1; }
    .estado.directo { justify-content: center; font-weight: 800; color: var(--rojo); }
    .equipos { display: grid; gap: 3px; min-width: 0; }
    .equipo { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 9px; min-width: 0; }
    .nombre { font-size: 0.94rem; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .goles { min-width: 22px; text-align: right; font-size: 1.18rem; font-weight: 800; line-height: 1; }
    .vivo .goles { color: var(--rojo); }
    .pierde .nombre, .pierde .goles { color: var(--suave); font-weight: 500; }
    .fav { color: #f5b301; font-size: 0.8em; margin-left: 5px; }
    .flecha { color: var(--borde); font-size: 1.4rem; }
    /* ¡Gol! La fila se ilumina unos segundos cuando cambia el marcador. */
    .fila.gol { animation: gol 1.2s ease-out 3; }
    .goles.cambio { animation: salto 0.6s ease-out 3; }
    @keyframes gol { 0% { background: rgba(217, 11, 32, 0.16); } 100% { background: transparent; } }
    @keyframes salto { 40% { transform: scale(1.35); } }
    @media (prefers-reduced-motion: reduce) { .fila.gol, .goles.cambio { animation: none; } .fila.gol { background: rgba(217, 11, 32, 0.1); } }
    @media (max-width: 420px) {
      .fila { grid-template-columns: 46px 1fr 10px; gap: 8px; padding: 8px 8px 8px 10px; }
      .estado { font-size: 0.98rem; }
    }
  `,
})
export class FilaPartido implements OnDestroy {
  private favoritos = inject(FavoritosService);
  fav = (id: number | null) => this.favoritos.es(id);

  /** Lado que acaba de marcar (se ve unos segundos tras una actualización), o null. */
  gol = signal<'local' | 'visitante' | null>(null);
  private anterior: { id: number; l: number | null; v: number | null } | null = null;
  private temporizador?: ReturnType<typeof setTimeout>;
  private avisoGol = effect(() => {
    const p = this.p();
    const a = this.anterior;
    this.anterior = { id: p.id, l: p.golesLocal, v: p.golesVisitante };
    if (!a || a.id !== p.id || p.estado !== 'inprogress') return;
    const lado = (p.golesLocal ?? 0) > (a.l ?? 0) ? 'local' : (p.golesVisitante ?? 0) > (a.v ?? 0) ? 'visitante' : null;
    if (!lado) return;
    this.gol.set(lado);
    clearTimeout(this.temporizador);
    this.temporizador = setTimeout(() => this.gol.set(null), 8000);
  });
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
  ngOnDestroy() { clearTimeout(this.temporizador); }
}
