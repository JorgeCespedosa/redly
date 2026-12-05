import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { ApiService, FichaEquipo, PartidoResumen } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Escudo } from '../../shared/escudo';
import { Estrella } from '../../shared/estrella';
import { FilaPartido } from '../../shared/fila-partido';
import { PanelAvisos } from '../../shared/panel-avisos';
import { diaDe, etiquetaDia, hace } from '../../shared/formato';

const NOMBRE_RACHA = { G: 'Ganado', E: 'Empate', P: 'Perdido' } as const;

/** Página de un equipo: racha, próximos partidos y últimos resultados. */
@Component({
  selector: 'app-equipo',
  imports: [RouterLink, Escudo, Estrella, FilaPartido, PanelAvisos],
  template: `
    <a class="volver" routerLink="/">‹ Partidos</a>
    @if (ficha(); as f) {
      <section class="cabecera tarjeta">
        <app-escudo [equipo]="f.equipo" [tamano]="56" />
        <div class="texto">
          <h1>{{ f.equipo.nombreLargo }}</h1>
          @if (f.racha.length) {
            <div class="racha" aria-label="Últimos resultados">
              @for (r of f.racha; track $index) { <span class="r" [attr.data-r]="r" [attr.title]="nombreRacha[r]">{{ r }}</span> }
            </div>
          }
        </div>
        <app-estrella [equipo]="f.equipo" />
      </section>
      <app-panel-avisos />

      @if (f.proximos.length) {
        <section class="tarjeta bloque">
          <header class="cabecera-bloque"><h2>Próximos partidos</h2></header>
          @for (p of f.proximos; track p.id) {
            <p class="contexto">{{ dia(p) }} · {{ p.competicion.nombre }}</p>
            <app-fila-partido [p]="p" [ahora]="ahora()" />
          }
        </section>
      }
      @if (f.tabla; as t) {
        <section class="tarjeta bloque">
          <header class="cabecera-bloque"><h2>{{ t.nombre }}</h2></header>
          <table class="tabla">
            <thead><tr><th>#</th><th class="izq">Equipo</th><th>PJ</th><th>DG</th><th>Pts</th></tr></thead>
            <tbody>
              @for (r of t.filas; track r.equipo.id) {
                <tr [class.propio]="r.equipo.id === f.equipo.id">
                  <td>{{ r.posicion }}</td>
                  <td class="izq"><a class="eq" [routerLink]="['/equipo', r.equipo.id]"><app-escudo [equipo]="r.equipo" [tamano]="18" />{{ r.equipo.nombre }}</a></td>
                  <td>{{ r.jugados }}</td>
                  <td>{{ r.favor - r.contra > 0 ? '+' : '' }}{{ r.favor - r.contra }}</td>
                  <td class="pts">{{ r.puntos }}</td>
                </tr>
              }
            </tbody>
          </table>
        </section>
      }
      @if (f.ultimos.length) {
        <section class="tarjeta bloque">
          <header class="cabecera-bloque"><h2>Últimos resultados</h2></header>
          @for (p of f.ultimos; track p.id) {
            <p class="contexto">{{ dia(p) }} · {{ p.competicion.nombre }}</p>
            <app-fila-partido [p]="p" [ahora]="ahora()" />
          }
        </section>
      }
      <p class="actualizado">Actualizado {{ hace(f.actualizado) }}</p>
    } @else if (error()) {
      <p class="error">{{ error() }}</p>
    } @else {
      <div class="tarjeta"><div class="esqueleto"></div><div class="esqueleto"></div><div class="esqueleto"></div></div>
    }
  `,
  styles: `
    .cabecera { display: flex; align-items: center; gap: 14px; padding: 16px; margin-bottom: 14px; }
    .texto { flex: 1; min-width: 0; }
    h1 { margin: 0 0 6px; font-size: 1.7rem; }
    .racha { display: flex; gap: 4px; }
    .r { width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; font-size: 0.72rem; font-weight: 800; color: #fff; }
    .r[data-r='G'] { background: #1f9d55; }
    .r[data-r='E'] { background: #8a8a94; }
    .r[data-r='P'] { background: var(--rojo); }
    .bloque { margin-bottom: 14px; overflow: hidden; }
    .contexto { margin: 0; padding: 8px 14px 0; font-size: 0.72rem; font-weight: 700; color: var(--suave); text-transform: uppercase; letter-spacing: 0.04em; }
    .contexto + app-fila-partido ::ng-deep .fila { border-top: 0; }
    .contexto:not(:first-of-type) { border-top: 1px solid var(--linea); }
    .tabla { width: 100%; border-collapse: collapse; font-size: 0.88rem; }
    .tabla th { font-size: 0.68rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--suave); padding: 7px 6px; text-align: center; }
    .tabla td { padding: 6px; border-top: 1px solid var(--linea); text-align: center; }
    .tabla .izq { text-align: left; }
    .tabla .pts { font-weight: 800; }
    .tabla tr.propio td { background: rgba(217, 11, 32, 0.08); font-weight: 750; }
    .tabla tr.propio td:first-child { box-shadow: inset 3px 0 0 var(--rojo); }
    .eq { display: inline-flex; align-items: center; gap: 8px; color: inherit; text-decoration: none; }
    .eq:hover { text-decoration: underline; }
    @media (max-width: 560px) { h1 { font-size: 1.3rem; } .cabecera { padding: 12px; gap: 10px; } }
  `,
})
export class EquipoPagina implements OnInit, OnDestroy {
  id = input.required<string>();
  private api = inject(ApiService);
  private titulo = inject(Title);
  ficha = signal<FichaEquipo | null>(null);
  error = signal('');
  ahora = signal(Date.now());
  nombreRacha = NOMBRE_RACHA;
  hace = hace;
  private refresco?: ReturnType<typeof setInterval>;
  private hayDirecto = computed(() => [...(this.ficha()?.ultimos ?? []), ...(this.ficha()?.proximos ?? [])].some((p) => p.estado === 'inprogress'));

  dia = (p: PartidoResumen) => (p.inicio ? etiquetaDia(diaDe(p.inicio)) : '');

  ngOnInit() {
    this.cargar();
    // Si juega ahora, se actualiza solo cada minuto.
    this.refresco = setInterval(() => { this.ahora.set(Date.now()); if (this.hayDirecto()) this.cargar(); }, 60_000);
  }
  ngOnDestroy() { clearInterval(this.refresco); }

  async cargar() {
    try {
      const f = await this.api.equipo(Number(this.id()));
      this.ficha.set(f);
      this.error.set('');
      this.titulo.setTitle(`${f.equipo.nombreLargo}: partidos y resultados · Redly`);
    } catch (e) {
      if (!this.ficha()) this.error.set(mensajeError(e));
    }
  }
}
