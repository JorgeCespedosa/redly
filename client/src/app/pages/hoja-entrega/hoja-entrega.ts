import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Entrega, REMITENTE } from '../../core/modelos';
import { fechaCorta, fechaHora, kg } from '../../shared/formato';
import { Lector, ResultadoLectura, avisar } from '../../shared/lector';

/** Hoja de entrega en A4 (para imprimir y firmar) y comprobación de la carga con el escáner. */
@Component({
  selector: 'app-hoja-entrega',
  imports: [RouterLink, Lector],
  templateUrl: './hoja-entrega.html',
  styleUrl: './hoja-entrega.css',
})
export class HojaEntrega implements OnInit {
  id = input.required<string>();
  private api = inject(ApiService);

  remitente = REMITENTE;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  entrega = signal<Entrega | null>(null);
  cargando = signal(true);
  error = signal('');
  lectura = signal<ResultadoLectura | null>(null);

  // Una fila por caja.
  filas = computed(() => (this.entrega()?.pedidos ?? []).flatMap((p) =>
    p.cajas.map((c) => ({ caja: c, pedido: p, de: p.cajas.length }))));

  // Comprobación de la carga: qué cajas se han leído y cuáles faltan.
  leidas = computed(() => new Set((this.entrega()?.cajasEscaneadas ?? []).map((c) => c.codigo)));
  faltan = computed(() => this.filas().filter((f) => !this.leidas().has(f.caja.codigo)));

  async ngOnInit() {
    try {
      this.entrega.set(await this.api.entrega(this.id()));
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  async escanear(codigo: string) {
    const yaEstaba = this.leidas().has(codigo);
    try {
      const r = await this.api.escanear(this.id(), codigo);
      if (r.enHoja && r.cajasEscaneadas) {
        const cajasEscaneadas = r.cajasEscaneadas;
        this.entrega.update((e) => (e ? { ...e, cajasEscaneadas } : e));
        const total = this.filas().length;
        const quedan = this.faltan().length;
        this.lectura.set({
          ok: true,
          texto: quedan === 0
            ? `✔ ${codigo}. Todas las cajas comprobadas (${total} de ${total})`
            : `✔ ${codigo}${yaEstaba ? ' (ya estaba leída)' : ''}. Van ${total - quedan} de ${total}`,
        });
        avisar(true);
      } else {
        this.lectura.set({ ok: false, texto: `✖ ${codigo}: ${r.mensaje}` });
        avisar(false);
      }
    } catch (err) {
      this.lectura.set({ ok: false, texto: mensajeError(err) });
      avisar(false);
    }
  }

  imprimir() {
    window.print();
  }
}
