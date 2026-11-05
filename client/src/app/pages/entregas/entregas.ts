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
    <h1>Entregas a la agencia</h1>
    <div class="tarjeta">
      <p>Prepara la hoja cuando venga el transportista. Los pedidos que incluyas pasarán a «Entregado a agencia».</p>
      <div class="acciones">
        <a class="boton verde" routerLink="/entregas/nueva">Nueva hoja de entrega</a>
      </div>
    </div>

    <h2>Hojas generadas</h2>
    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <div class="error">{{ error() }}</div> }
    @for (e of entregas(); track e._id) {
      <a class="tarjeta hoja" [routerLink]="['/entregas', e._id]">
        <strong>{{ fechaHora(e.generadaEn) }}</strong>
        <span>{{ e.totales.pedidos }} pedidos · {{ e.totales.cajas }} cajas · {{ kg(e.totales.kg) }} kg</span>
        <span [class.falta]="e.cajasEscaneadas.length < e.totales.cajas">
          Carga comprobada: {{ e.cajasEscaneadas.length }} de {{ e.totales.cajas }} cajas
        </span>
        <span [class.falta]="!e.tieneFoto">{{ e.tieneFoto ? 'Con foto' : 'Sin foto de la recogida' }}</span>
      </a>
    } @empty {
      @if (!cargando()) { <p class="cargando">Todavía no hay hojas.</p> }
    }
  `,
  styles: `
    .hoja { display: flex; flex-direction: column; gap: 4px; color: inherit; text-decoration: none; }
    .falta { color: var(--naranja); font-weight: 600; }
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
