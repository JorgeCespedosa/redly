import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, FiltroPedidos } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { ESTADOS, Estado, Pedido, textoEstado, textoIncidencia } from '../../core/modelos';
import { fechaCorta, fechaHora, hoy, kg } from '../../shared/formato';
import { Lector, ResultadoLectura, avisar } from '../../shared/lector';

const CLAVE_FILTRO = 'pedidos.filtro.v2';

// Pestañas de la lista. Por defecto, «Todos»: los pedidos enviados no desaparecen.
const PESTANAS = [
  { valor: '', texto: 'Todos' },
  { valor: 'abiertos', texto: 'Sin enviar' },
  { valor: 'entregado_agencia,entregado_cliente', texto: 'Enviados' },
  { valor: 'incidencia', texto: 'Incidencias' },
];

function filtroGuardado(): FiltroPedidos {
  try {
    const { desde, hasta, estado = '', q } = JSON.parse(sessionStorage.getItem(CLAVE_FILTRO) || '{}');
    return { desde, hasta, estado, q };
  } catch {
    return { estado: '' };
  }
}

@Component({
  selector: 'app-pedidos-lista',
  imports: [FormsModule, RouterLink, Lector],
  templateUrl: './pedidos-lista.html',
  styleUrl: './pedidos-lista.css',
})
export class PedidosLista implements OnInit {
  private api = inject(ApiService);
  private router = inject(Router);

  estados = ESTADOS;
  pestanas = PESTANAS;
  textoEstado = textoEstado;
  textoIncidencia = textoIncidencia;
  fechaCorta = fechaCorta;
  fechaHora = fechaHora;
  kg = kg;

  filtro: FiltroPedidos = filtroGuardado();
  pedidos = signal<Pedido[]>([]);
  cargando = signal(false);
  error = signal('');
  cambiando = signal<string | null>(null); // id del pedido cuyo estado se está guardando
  lectura = signal<ResultadoLectura | null>(null);
  exportando = signal(false);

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

  // Al leer una caja se muestra su pedido, esté en el estado que esté.
  async buscarCaja(codigo: string) {
    this.filtro = { q: codigo };
    await this.buscar();
    const p = this.pedidos()[0];
    const ok = this.pedidos().length === 1;
    this.lectura.set(ok
      ? { ok, texto: `${codigo}: pedido ${p.codigo} · ${p.destinatario.nombre} · ${textoEstado(p.estado)}` }
      : { ok, texto: `${codigo}: no se encuentra ningún pedido` });
    avisar(ok);
  }

  soloHoy() {
    this.filtro = { ...this.filtro, desde: hoy(), hasta: hoy() };
    this.buscar();
  }

  limpiar() {
    this.filtro = { estado: '' };
    this.buscar();
  }

  elegirPestana(valor: string) {
    this.filtro = { ...this.filtro, estado: valor };
    this.buscar();
  }

  async cambiarEstado(p: Pedido, estado: Estado) {
    if (p.estado === estado || this.cambiando()) return;
    // La incidencia necesita tipo y nota: se apunta en la ficha del pedido.
    if (estado === 'incidencia') {
      this.router.navigate(['/pedidos', p._id], { fragment: 'incidencia' });
      return;
    }
    this.cambiando.set(p._id);
    try {
      const actualizado = await this.api.cambiarEstado(p._id, estado);
      this.pedidos.update((l) => l.map((x) => (x._id === p._id ? { ...x, ...actualizado } : x)));
    } catch (e) {
      alert(mensajeError(e));
    } finally {
      this.cambiando.set(null);
    }
  }

  // Descarga un CSV (se abre con Excel) con los pedidos entre las fechas del filtro.
  async exportar() {
    this.exportando.set(true);
    try {
      const r = await this.api.exportarCsv(this.filtro.desde, this.filtro.hasta);
      const nombre = /filename="([^"]+)"/.exec(r.headers.get('Content-Disposition') || '')?.[1] || 'pedidos.csv';
      const url = URL.createObjectURL(r.body!);
      const a = document.createElement('a');
      a.href = url;
      a.download = nombre;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
    } catch (e) {
      alert(mensajeError(e));
    } finally {
      this.exportando.set(false);
    }
  }

  imprimirTodas() {
    const ids = this.pedidos().map((p) => p._id);
    if (ids.length > 300) return alert('Son demasiados pedidos. Filtra un poco más (máximo 300).');
    this.router.navigate(['/etiquetas'], { queryParams: { ids: ids.join(',') } });
  }
}
