import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { confirmarYEliminar } from '../../shared/eliminar-pedido';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import {
  Entrega, Pedido, REMITENTE, TIPOS_INCIDENCIA, TipoIncidencia, textoEstado, textoIncidencia,
} from '../../core/modelos';
import { fechaCorta, fechaHora, kg } from '../../shared/formato';

/**
 * Ficha completa de un pedido: todo lo necesario para reclamar a la agencia
 * (cajas, pesos, hora de entrega, comprobación de carga e historial)
 * y el formulario para marcar una incidencia.
 */
@Component({
  selector: 'app-pedido-detalle',
  imports: [FormsModule, RouterLink],
  templateUrl: './pedido-detalle.html',
  styleUrl: './pedido-detalle.css',
})
export class PedidoDetalle implements OnInit {
  id = input.required<string>();
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);

  tipos = TIPOS_INCIDENCIA;
  remitente = REMITENTE;
  textoEstado = textoEstado;
  textoIncidencia = textoIncidencia;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  pedido = signal<Pedido | null>(null);
  entrega = signal<Entrega | null>(null);
  cargando = signal(true);
  guardando = signal(false);
  error = signal('');
  aviso = signal('');

  tipo: TipoIncidencia | '' = '';
  nota = '';

  // Hora a la que se leyó cada caja al cargar el camión (si se comprobó).
  lecturas = computed(() => new Map((this.entrega()?.cajasEscaneadas ?? []).map((c) => [c.codigo, c.fecha])));

  async ngOnInit() {
    try {
      const p = await this.api.pedido(this.id());
      this.pedido.set(p);
      this.tipo = p.incidencia?.tipo ?? '';
      this.nota = p.estado === 'incidencia' ? p.incidencia?.nota ?? '' : '';
      if (p.entregaId) {
        this.entrega.set(await this.api.entrega(p.entregaId));
      }
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.cargando.set(false);
    }
    // Viniendo del botón «Incidencia» de la lista, baja directamente al formulario.
    if (this.ruta.snapshot.fragment === 'incidencia') {
      setTimeout(() => document.getElementById('incidencia')?.scrollIntoView({ behavior: 'smooth' }), 100);
    }
  }

  async guardarIncidencia() {
    if (!this.tipo) return this.error.set('Elige qué ha pasado');
    this.guardando.set(true);
    this.error.set('');
    this.aviso.set('');
    try {
      const p = await this.api.cambiarEstado(this.id(), 'incidencia', this.nota.trim(), this.tipo);
      this.pedido.set(await this.api.pedido(p._id)); // con el historial actualizado
      this.aviso.set('Incidencia guardada');
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.guardando.set(false);
    }
  }

  imprimir() {
    window.print();
  }

  async eliminar() {
    const p = this.pedido();
    if (p && (await confirmarYEliminar(this.api, p))) this.router.navigate(['/pedidos']);
  }
}
