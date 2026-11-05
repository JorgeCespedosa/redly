import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Entrega, REMITENTE, textoAgencia } from '../../core/modelos';
import { fechaCorta, fechaHora, kg } from '../../shared/formato';
import { reducirFoto } from '../../shared/reducir-foto';

/** Hoja de entrega en A4 (para imprimir y firmar) y foto de la recogida. */
@Component({
  selector: 'app-hoja-entrega',
  imports: [RouterLink],
  templateUrl: './hoja-entrega.html',
  styleUrl: './hoja-entrega.css',
})
export class HojaEntrega implements OnInit, OnDestroy {
  id = input.required<string>();
  private api = inject(ApiService);

  remitente = REMITENTE;
  textoAgencia = textoAgencia;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  entrega = signal<Entrega | null>(null);
  fotoUrl = signal<string | null>(null);
  cargando = signal(true);
  subiendo = signal(false);
  error = signal('');
  aviso = signal('');

  // Una fila por caja.
  filas = computed(() => (this.entrega()?.pedidos ?? []).flatMap((p) =>
    p.cajas.map((c) => ({ caja: c, pedido: p, de: p.cajas.length }))));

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
