import { Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Pedido, textoIncidencia } from '../../core/modelos';
import { fechaCorta, fechaHora, kg } from '../../shared/formato';

/** Pedidos con incidencia abierta. Cada uno lleva a su ficha con los datos para reclamar. */
@Component({
  selector: 'app-incidencias',
  imports: [RouterLink],
  template: `
    <h1>Incidencias</h1>
    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <div class="error">{{ error() }}</div> }
    @for (p of pedidos(); track p._id) {
      <a class="tarjeta incidencia" [routerLink]="['/pedidos', p._id]">
        <span class="arriba"><strong>{{ p.codigo }}</strong> <span class="tipo">{{ textoIncidencia(p.incidencia?.tipo) }}</span></span>
        <span class="nombre">{{ p.destinatario.nombre }} · {{ p.destinatario.localidad }}</span>
        @if (p.incidencia?.nota) { <span>{{ p.incidencia?.nota }}</span> }
        <span class="suave">
          Pedido del {{ fechaCorta(p.dia) }} · {{ p.cajas.length }} caja(s), {{ kg(p.totalKg) }} kg
          @if (p.entregadoAgenciaEn) { · entregado {{ fechaHora(p.entregadoAgenciaEn) }} }
        </span>
      </a>
    } @empty {
      @if (!cargando()) { <p class="cargando">No hay incidencias abiertas. 👍</p> }
    }
    <p class="ayuda">Cuando se resuelva, cambia el estado del pedido (por ejemplo, a «Entregado al cliente») desde la lista de pedidos.</p>
  `,
  styles: `
    .incidencia { display: flex; flex-direction: column; gap: 4px; color: inherit; text-decoration: none; border-left: 8px solid var(--rojo); }
    .arriba { display: flex; gap: 10px; align-items: center; font-size: 1.15rem; }
    .tipo { color: #fff; background: var(--rojo); border-radius: 6px; padding: 1px 10px; font-size: 0.9rem; font-weight: 700; }
    .nombre { font-weight: 700; }
    .suave { color: var(--suave); font-size: 0.9rem; }
  `,
})
export class Incidencias implements OnInit {
  private api = inject(ApiService);
  textoIncidencia = textoIncidencia;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;
  pedidos = signal<Pedido[]>([]);
  cargando = signal(true);
  error = signal('');

  async ngOnInit() {
    try {
      this.pedidos.set(await this.api.pedidos({ estado: 'incidencia' }));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }
}
