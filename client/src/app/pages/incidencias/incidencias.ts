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
    <p class="ayuda intro">Pedidos con un problema abierto. Entra en cada uno para ver los datos para reclamar.
      Cuando se resuelva, cambia su estado desde Pedidos.</p>
    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <p class="error">{{ error() }}</p> }
    @for (p of pedidos(); track p._id) {
      <a class="tarjeta incidencia" [routerLink]="['/pedidos', p._id]">
        <span class="arriba">
          <strong class="mono">{{ p.codigo }}</strong>
          <span class="estado" data-estado="incidencia">{{ textoIncidencia(p.incidencia?.tipo) }}</span>
        </span>
        <span class="nombre">{{ p.destinatario.nombre }} · {{ p.destinatario.localidad }}</span>
        @if (p.incidencia?.nota) { <span>{{ p.incidencia?.nota }}</span> }
        <span class="suave">
          Pedido del {{ fechaCorta(p.dia) }} · {{ p.cajas.length }} {{ p.cajas.length === 1 ? 'caja' : 'cajas' }}, {{ kg(p.totalKg) }} kg
          @if (p.entregadoAgenciaEn) { · enviado {{ fechaHora(p.entregadoAgenciaEn) }} }
        </span>
      </a>
    } @empty {
      @if (!cargando()) { <p class="vacio">No hay incidencias abiertas.</p> }
    }
  `,
  styles: `
    .intro { margin: -6px 0 18px; }
    .incidencia { display: flex; flex-direction: column; gap: 4px; color: inherit; text-decoration: none; margin-bottom: 10px; }
    .incidencia:hover { border-color: var(--borde); }
    .arriba { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .nombre { font-weight: 700; }
    .suave { color: var(--suave); font-size: 0.92rem; }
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
