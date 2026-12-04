import { Component, afterNextRender, computed, inject, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, SeguimientoPublico } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { CabeceraPublica } from '../../shared/cabecera-publica';
import { PieLegal } from '../../shared/pie-legal';
import { fechaCorta, fechaHora } from '../../shared/formato';
import { Lector, avisar } from '../../shared/lector';

/**
 * Seguimiento público: quien recibe una caja escanea (o escribe) su código y ve el estado del envío.
 * /seguimiento?c=261105-K7Q4-1 muestra directamente esa caja; ?camara=1 abre la cámara al entrar.
 */
@Component({
  selector: 'app-seguimiento',
  imports: [CabeceraPublica, Lector, PieLegal, RouterLink],
  template: `
    <app-cabecera-publica />
    <main class="contenedor">
      <h1>Seguimiento de tu caja</h1>
      <p class="ayuda intro">Escanea el código de barras de la etiqueta o escribe el código que aparece debajo, por ejemplo 261105-K7Q4-1.</p>

      <section class="tarjeta">
        <app-lector [destacado]="true" (leido)="consultar($event)" />
      </section>

      @if (buscando()) { <p class="cargando">Buscando…</p> }
      @if (error()) {
        <p class="error">{{ error() }}</p>
        @if (ultimo()) {
          <p class="ayuda">¿Es el número de seguimiento de una agencia (SEUR, Correos, GLS…)?
            <a routerLink="/buscar" [queryParams]="{ n: ultimo() }">Búscalo en el buscador de paquetes</a>.</p>
        }
      }

      @if (resultado(); as r) {
        <section class="tarjeta resultado" aria-live="polite">
          <p class="rotulo">Caja</p>
          <p class="codigo mono">{{ r.codigo }}</p>
          <span class="estado grande" [attr.data-estado]="r.estado">{{ titulo() }}</span>
          <p class="explicacion">{{ explicacion() }}</p>
          <dl>
            <dt>Pedido</dt><dd class="mono">{{ r.pedido }}</dd>
            @if (r.caja) { <dt>Caja</dt><dd>{{ r.caja.n }} de {{ r.caja.de }}</dd> }
            @else { <dt>Cajas</dt><dd>{{ r.cajas }}</dd> }
            <dt>Fecha del pedido</dt><dd>{{ fechaCorta(r.dia) }}</dd>
            @if (r.enviadoEn) { <dt>Enviado</dt><dd>{{ fechaHora(r.enviadoEn) }}</dd> }
            @if (r.entregadoEn) { <dt>Entregado</dt><dd>{{ fechaHora(r.entregadoEn) }}</dd> }
          </dl>
        </section>
      }
    </main>
    <footer class="pie-legal"><app-pie-legal /></footer>
  `,
  styles: `
    .pie-legal { display: flex; justify-content: center; padding: 24px 16px 32px; }
    .contenedor { max-width: 640px; margin: 0 auto; padding: 28px 16px 56px; }
    .intro { margin: -8px 0 18px; }
    .resultado { text-align: left; }
    .rotulo { margin: 0; color: var(--suave); font-size: 0.8rem; font-weight: 650; text-transform: uppercase; letter-spacing: 0.08em; }
    .codigo { font-size: 1.5rem; font-weight: 800; margin: 2px 0 14px; }
    .estado.grande { font-size: 1.05rem; padding: 6px 14px 6px 12px; }
    .explicacion { margin: 12px 0 18px; font-size: 1.05rem; }
    dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 18px; margin: 0; padding-top: 16px; border-top: 1px solid var(--linea); }
    dt { color: var(--suave); }
    dd { margin: 0; font-weight: 650; }
  `,
})
export class Seguimiento {
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);
  private lector = viewChild(Lector);

  fechaCorta = fechaCorta;
  fechaHora = fechaHora;

  resultado = signal<SeguimientoPublico | null>(null);
  ultimo = signal(''); // último código buscado, para ofrecer el buscador de paquetes si no es de Redly
  buscando = signal(false);
  error = signal('');

  titulo = computed(() => ({
    pendiente: 'Preparando el pedido',
    preparado: 'Preparando el pedido',
    entregado_agencia: 'Enviado',
    entregado_cliente: 'Entregado',
    incidencia: 'En revisión',
  })[this.resultado()?.estado ?? 'pendiente']);

  explicacion = computed(() => {
    const r = this.resultado();
    if (!r) return '';
    switch (r.estado) {
      case 'entregado_agencia': return `Salió con el transportista el ${fechaHora(r.enviadoEn ?? undefined)}. Está de camino.`;
      case 'entregado_cliente': return 'El envío ya se ha entregado.';
      case 'incidencia': return 'Hay una incidencia con este envío y la empresa ya la está revisando.';
      default: return 'La empresa está preparando el pedido. Todavía no ha salido.';
    }
  });

  constructor() {
    const params = this.ruta.snapshot.queryParamMap;
    const codigo = params.get('c');
    if (codigo) this.consultar(codigo);
    // Desde el botón «Escanear» de la cabecera, la cámara se abre directamente.
    if (params.get('camara') === '1' && !codigo) {
      afterNextRender(() => this.lector()?.abrirCamara());
    }
  }

  async consultar(codigo: string) {
    const limpio = codigo.trim().toUpperCase();
    if (!limpio) return;
    this.lector()?.cerrarCamara();
    this.buscando.set(true);
    this.error.set('');
    this.resultado.set(null);
    this.ultimo.set(limpio);
    // La dirección se puede compartir: /seguimiento?c=CÓDIGO
    this.router.navigate([], { queryParams: { c: limpio }, replaceUrl: true });
    try {
      this.resultado.set(await this.api.seguimiento(limpio));
      avisar(true);
    } catch (e) {
      this.error.set(mensajeError(e));
      avisar(false);
    } finally {
      this.buscando.set(false);
    }
  }
}
