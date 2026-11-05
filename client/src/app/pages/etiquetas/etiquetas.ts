import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiService } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Caja, Pedido, REMITENTE, textoAgencia } from '../../core/modelos';
import { CodigoBarras } from '../../shared/codigo-barras';
import { fechaCorta, kg } from '../../shared/formato';

interface Etiqueta {
  pedido: Pedido;
  caja: Caja;
}

/**
 * Una etiqueta de 100×150 mm por caja. /etiquetas?ids=id1,id2 imprime las de varios pedidos.
 * El contenido del pedido NO se muestra aquí en ningún caso.
 */
@Component({
  selector: 'app-etiquetas',
  imports: [CodigoBarras, RouterLink],
  templateUrl: './etiquetas.html',
  styleUrl: './etiquetas.css',
})
export class Etiquetas implements OnInit {
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);

  remitente = REMITENTE;
  kg = kg;
  fechaCorta = fechaCorta;
  textoAgencia = textoAgencia;

  etiquetas = signal<Etiqueta[]>([]);
  cargando = signal(true);
  error = signal('');

  async ngOnInit() {
    const ids = (this.ruta.snapshot.queryParamMap.get('ids') || '').split(',').filter(Boolean);
    if (!ids.length) {
      this.error.set('No hay pedidos para imprimir');
      this.cargando.set(false);
      return;
    }
    try {
      const pedidos = await this.api.pedidosPorIds(ids);
      this.etiquetas.set(pedidos.flatMap((pedido) => pedido.cajas.map((caja) => ({ pedido, caja }))));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  imprimir() {
    window.print();
  }
}
