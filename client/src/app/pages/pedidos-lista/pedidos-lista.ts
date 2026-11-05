import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, FiltroPedidos } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { AGENCIAS, ESTADOS, Estado, Pedido, textoAgencia, textoEstado } from '../../core/modelos';
import { fechaCorta, fechaHora, hoy, kg } from '../../shared/formato';

const CLAVE_FILTRO = 'pedidos.filtro';

function filtroGuardado(): FiltroPedidos {
  try {
    return { estado: 'abiertos', ...JSON.parse(sessionStorage.getItem(CLAVE_FILTRO) || '{}') };
  } catch {
    return { estado: 'abiertos' };
  }
}

@Component({
  selector: 'app-pedidos-lista',
  imports: [FormsModule, RouterLink],
  templateUrl: './pedidos-lista.html',
  styleUrl: './pedidos-lista.css',
})
export class PedidosLista implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  agencias = AGENCIAS;
  estados = ESTADOS;
  textoEstado = textoEstado;
  textoAgencia = textoAgencia;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  filtro: FiltroPedidos = filtroGuardado();
  pedidos = signal<Pedido[]>([]);
  cargando = signal(false);
  error = signal('');
  cambiando = signal<string | null>(null); // id del pedido cuyo estado se está guardando

  resumen = computed(() => {
    const l = this.pedidos();
    return {
      pedidos: l.length,
      cajas: l.reduce((s, p) => s + p.cajas.length, 0),
      kg: l.reduce((s, p) => s + p.totalKg, 0),
    };
  });

  ngOnInit() {
    this.buscar();
  }

  async buscar() {
    try {
      sessionStorage.setItem(CLAVE_FILTRO, JSON.stringify(this.filtro));
    } catch { /* sin almacenamiento: no pasa nada */ }
    this.cargando.set(true);
    this.error.set('');
    try {
      this.pedidos.set(await this.api.pedidos(this.filtro));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  soloHoy() {
    this.filtro = { ...this.filtro, desde: hoy(), hasta: hoy() };
    this.buscar();
  }

  limpiar() {
    this.filtro = { estado: 'abiertos' };
    this.buscar();
  }

  async cambiarEstado(p: Pedido, estado: Estado) {
    if (p.estado === estado || this.cambiando()) return;
    let nota: string | undefined;
    if (estado === 'incidencia') {
      const texto = prompt('¿Qué ha pasado? (no ha llegado, caja abierta, peso distinto…)');
      if (texto === null) return;
      nota = texto;
    }
    this.cambiando.set(p._id);
    try {
      const actualizado = await this.api.cambiarEstado(p._id, estado, nota);
      this.pedidos.update((l) => l.map((x) => (x._id === p._id ? { ...x, ...actualizado } : x)));
    } catch (e) {
      alert(mensajeError(e));
    } finally {
      this.cambiando.set(null);
    }
  }

  imprimirTodas() {
    const ids = this.pedidos().map((p) => p._id);
    if (ids.length > 300) return alert('Son demasiados pedidos. Filtra un poco más (máximo 300).');
    this.router.navigate(['/etiquetas'], { queryParams: { ids: ids.join(',') } });
  }
}
