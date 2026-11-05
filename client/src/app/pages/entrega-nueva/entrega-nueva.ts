import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Pedido, textoEstado } from '../../core/modelos';
import { fechaCorta, kg } from '../../shared/formato';

/** Elegir qué pedidos se entregan hoy a la agencia y generar la hoja. */
@Component({
  selector: 'app-entrega-nueva',
  imports: [RouterLink],
  template: `
    <a class="volver" routerLink="/entregas">← Entregas</a>
    <h1>Nueva hoja de entrega</h1>
    @if (cargando()) { <p class="cargando">Cargando…</p> }
    @if (error()) { <p class="error">{{ error() }}</p> }

    @if (!cargando() && !pedidos().length) {
      <p class="vacio">No hay pedidos sin enviar.</p>
    }

    @if (pedidos().length) {
      <p class="ayuda intro">Marca los pedidos que se lleva el transportista. Vienen marcados los que están «Preparado».</p>
      @for (p of pedidos(); track p._id) {
        <label class="tarjeta candidato" [class.marcado]="marcados().has(p._id)">
          <input type="checkbox" [checked]="marcados().has(p._id)" (change)="alternar(p._id)" />
          <span class="datos">
            <span class="linea1"><strong class="mono">{{ p.codigo }}</strong>
              <span class="estado" [attr.data-estado]="p.estado">{{ textoEstado(p.estado) }}</span></span>
            <strong>{{ p.destinatario.nombre }}</strong>
            <span class="suave">{{ p.destinatario.cp }} {{ p.destinatario.localidad }} · {{ p.cajas.length }} {{ p.cajas.length === 1 ? 'caja' : 'cajas' }} · {{ kg(p.totalKg) }} kg</span>
          </span>
        </label>
      }
      <div class="pie">
        <span class="totales">{{ elegidos().length }} {{ elegidos().length === 1 ? 'pedido' : 'pedidos' }} · {{ totalCajas() }} {{ totalCajas() === 1 ? 'caja' : 'cajas' }} · {{ kg(totalKg()) }} kg</span>
        <button type="button" class="principal" [disabled]="!elegidos().length || generando()" (click)="generar()">
          {{ generando() ? 'Generando…' : 'Generar hoja' }}
        </button>
      </div>
    }
  `,
  styles: `
    .intro { margin: -6px 0 16px; }
    .candidato { display: flex; gap: 14px; align-items: flex-start; font-weight: 400; cursor: pointer; margin: 0 0 10px; }
    .candidato.marcado { border-color: var(--tinta); box-shadow: 0 0 0 1px var(--tinta); }
    .candidato input { width: 26px; height: 26px; flex: none; margin: 2px 0 0; accent-color: var(--tinta); }
    .datos { display: flex; flex-direction: column; gap: 2px; }
    .linea1 { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; }
    .suave { color: var(--suave); }
    .pie { position: sticky; bottom: 0; display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap;
      padding: 14px 16px; margin: 16px -16px 0; background: var(--papel); border-top: 1px solid var(--linea); }
    .totales { font-weight: 750; }
  `,
})
export class EntregaNueva implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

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
      const lista = await this.api.candidatos();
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
      const entrega = await this.api.crearEntrega(this.elegidos().map((p) => p._id));
      this.router.navigate(['/entregas', entrega._id], { replaceUrl: true });
    } catch (e) {
      this.error.set(mensajeError(e));
      this.generando.set(false);
    }
  }
}
