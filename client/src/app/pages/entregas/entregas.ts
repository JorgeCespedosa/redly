import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Entrega } from '../../core/modelos';
import { fechaHora, kg } from '../../shared/formato';

@Component({
  selector: 'app-entregas',
  imports: [RouterLink],
  template: `
    <div class="cabecera-pagina">
      <h1>Entregas</h1>
      <a class="boton principal" routerLink="/entregas/nueva">Nueva hoja de entrega</a>
    </div>
    <p class="ayuda intro">Cuando venga el transportista, prepara la hoja: los pedidos que incluyas pasan a «Enviado».</p>

    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <p class="error">{{ error() }}</p> }
    @for (e of entregas(); track e._id) {
      <a class="tarjeta hoja" [routerLink]="['/entregas', e._id]">
        <span class="cuando">{{ fechaHora(e.generadaEn) }}</span>
        <span class="cifras">{{ e.totales.pedidos }} pedidos · {{ e.totales.cajas }} cajas · {{ kg(e.totales.kg) }} kg</span>
        <span class="carga" [class.completa]="e.cajasEscaneadas.length >= e.totales.cajas">
          {{ e.cajasEscaneadas.length >= e.totales.cajas ? '✔ Carga comprobada' : 'Carga comprobada ' + e.cajasEscaneadas.length + '/' + e.totales.cajas }}
        </span>
        <span class="flecha" aria-hidden="true">›</span>
      </a>
    } @empty {
      @if (!cargando()) { <p class="vacio">Todavía no hay hojas de entrega.</p> }
    }
  `,
  styles: `
    .intro { margin: -4px 0 18px; }
    .hoja { display: grid; grid-template-columns: 1fr auto; gap: 2px 12px; align-items: center;
      color: inherit; text-decoration: none; margin-bottom: 10px; }
    .hoja:hover { border-color: var(--borde); }
    .cuando { font-weight: 750; }
    .cifras, .carga { grid-column: 1; color: var(--suave); }
    .carga.completa { color: var(--exito); font-weight: 650; }
    .flecha { grid-column: 2; grid-row: 1 / span 3; font-size: 1.8rem; color: var(--borde); }
  `,
})
export class Entregas implements OnInit {
  private api = inject(ApiService);
  fechaHora = fechaHora;
  kg = kg;
  entregas = signal<Entrega[]>([]);
  cargando = signal(true);
  error = signal('');

  async ngOnInit() {
    try {
      this.entregas.set(await this.api.entregas());
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }
}
