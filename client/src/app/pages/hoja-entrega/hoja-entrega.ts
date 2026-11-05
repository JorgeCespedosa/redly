import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Entrega, REMITENTE } from '../../core/modelos';
import { fechaCorta, fechaHora, kg } from '../../shared/formato';
import { reducirFoto } from '../../shared/reducir-foto';
import { Lector, ResultadoLectura, avisar } from '../../shared/lector';

/** Hoja de entrega en A4 (para imprimir y firmar) y foto de la recogida. */
@Component({
  selector: 'app-hoja-entrega',
  imports: [RouterLink, Lector],
  templateUrl: './hoja-entrega.html',
  styleUrl: './hoja-entrega.css',
})
export class HojaEntrega implements OnInit, OnDestroy {
  id = input.required<string>();
  private api = inject(ApiService);

  remitente = REMITENTE;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  entrega = signal<Entrega | null>(null);
  fotoUrl = signal<string | null>(null);
  cargando = signal(true);
  subiendo = signal(false);
  error = signal('');
  aviso = signal('');

  lectura = signal<ResultadoLectura | null>(null);

  // Una fila por caja.
  filas = computed(() => (this.entrega()?.pedidos ?? []).flatMap((p) =>
    p.cajas.map((c) => ({ caja: c, pedido: p, de: p.cajas.length }))));

  // Comprobación de la carga: qué cajas se han leído y cuáles faltan.
  leidas = computed(() => new Set((this.entrega()?.cajasEscaneadas ?? []).map((c) => c.codigo)));
  faltan = computed(() => this.filas().filter((f) => !this.leidas().has(f.caja.codigo)));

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

  async ngOnInit() {
    try {
      const e = await this.api.entrega(this.id());
      this.entrega.set(e);
      if (e.tieneFoto) this.cargarFoto();
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.cargando.set(false);
    }
  }

  ngOnDestroy() {
    const url = this.fotoUrl();
    if (url) URL.revokeObjectURL(url);
  }

  private async cargarFoto() {
    try {
      const blob = await this.api.foto(this.id());
      const anterior = this.fotoUrl();
      if (anterior) URL.revokeObjectURL(anterior);
      this.fotoUrl.set(URL.createObjectURL(blob));
    } catch {
      this.aviso.set('No se ha podido cargar la foto');
    }
  }

  imprimir() {
    window.print();
  }

  async subirFoto(ev: Event) {
    const campo = ev.target as HTMLInputElement;
    const archivo = campo.files?.[0];
    if (!archivo) return;
    this.subiendo.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const reducida = await reducirFoto(archivo);
      await this.api.subirFoto(this.id(), reducida);
      this.entrega.update((e) => (e ? { ...e, tieneFoto: true } : e));
      await this.cargarFoto();
      this.aviso.set('Foto guardada');
    } catch (err) {
      this.error.set(err instanceof Error && !('status' in err) ? err.message : mensajeError(err));
    } finally {
      this.subiendo.set(false);
      campo.value = '';
    }
  }
}
