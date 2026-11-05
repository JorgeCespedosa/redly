import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Agencia, Pedido, textoAgencia, textoEstado } from '../../core/modelos';
import { fechaCorta, kg } from '../../shared/formato';

/** Elegir qué pedidos se entregan hoy a la agencia y generar la hoja. */
@Component({
  selector: 'app-entrega-nueva',
  imports: [RouterLink],
  template: `
    <h1>Hoja de entrega · {{ textoAgencia(agencia()) }}</h1>
    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <div class="error">{{ error() }}</div> }

    @if (!cargando() && !pedidos().length) {
      <p class="cargando">No hay pedidos sin enviar de {{ textoAgencia(agencia()) }}.</p>
      <a class="boton secundario" routerLink="/entregas">Volver</a>
    }

    @if (pedidos().length) {
      <p>Marca los pedidos que se lleva el transportista. Vienen marcados los que están «Preparado».</p>
      @for (p of pedidos(); track p._id) {
        <label class="tarjeta candidato" [class.marcado]="marcados().has(p._id)">
          <input type="checkbox" [checked]="marcados().has(p._id)" (change)="alternar(p._id)" />
          <span>
            <strong>{{ p.codigo }} · {{ p.destinatario.nombre }}</strong><br />
            {{ p.destinatario.cp }} {{ p.destinatario.localidad }} · {{ p.cajas.length }} caja(s) · {{ kg(p.totalKg) }} kg<br />
            <span class="estado" [class.pendiente]="p.estado === 'pendiente'">{{ textoEstado(p.estado) }}</span>
          </span>
        </label>
      }
      <div class="tarjeta totales">
        {{ elegidos().length }} pedidos · {{ totalCajas() }} cajas · {{ kg(totalKg()) }} kg
      </div>
      <div class="acciones">
        <button type="button" class="verde ancho" [disabled]="!elegidos().length || generando()" (click)="generar()">
          {{ generando() ? 'Generando…' : 'Generar hoja y marcar como entregados' }}
        </button>
      </div>
    }
  `,
  styles: `
    .candidato { display: flex; gap: 14px; align-items: flex-start; font-weight: 400; cursor: pointer; margin: 0 0 10px; border: 3px solid transparent; }
    .candidato.marcado { border-color: var(--verde); }
    .candidato input { width: 28px; height: 28px; flex: none; margin-top: 2px; }
    .estado { color: var(--suave); }
    .estado.pendiente { color: var(--naranja); font-weight: 700; }
    .totales { font-size: 1.15rem; font-weight: 700; }
  `,
})
export class EntregaNueva implements OnInit {
  agencia = input.required<Agencia>();
  private api = inject(ApiService);
  private router = inject(Router);

  textoAgencia = textoAgencia;
  textoEstado = textoEstado;
  fechaCorta = fechaCorta;
  kg = kg;

  pedidos = signal<Pedido[]>([]);
  marcados = signal(new Set<string>());
  cargando = signal(true);
  generando = signal(false);
  error = signal('');

  elegidos = computed(() => this.pedidos().filter((p) => this.marcados().has(p._id)));
  totalCajas = computed(() => this.elegidos().reduce((s, p) => s + p.cajas.length, 0));
  totalKg = computed(() => this.elegidos().reduce((s, p) => s + p.totalKg, 0));

  async ngOnInit() {
    try {
      const lista = await this.api.candidatos(this.agencia());
      this.pedidos.set(lista);
      this.marcados.set(new Set(lista.filter((p) => p.estado === 'preparado').map((p) => p._id)));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  alternar(id: string) {
    this.marcados.update((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  async generar() {
    const n = this.elegidos().length;
    if (!confirm(`Se marcarán ${n} pedido(s) como «Entregado a agencia» con la hora de ahora. ¿Seguir?`)) return;
    this.generando.set(true);
    this.error.set('');
    try {
      const entrega = await this.api.crearEntrega(this.agencia(), this.elegidos().map((p) => p._id));
      this.router.navigate(['/entregas', entrega._id], { replaceUrl: true });
    } catch (e) {
      this.error.set(mensajeError(e));
      this.generando.set(false);
    }
  }
}
