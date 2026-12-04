import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Cliente, Destinatario, Entrega, Estado, Pedido } from './modelos';

export interface DatosPedido {
  clienteId?: string | null;
  destinatario: Destinatario;
  pesos: string[];
  contenido: string;
  observaciones: string;
}

export interface ResultadoEscaneo {
  enHoja: boolean;
  codigo: string;
  mensaje?: string;
  cajasEscaneadas?: Entrega['cajasEscaneadas'];
}

/** Lo que ve cualquiera al escanear una caja: sin datos personales. */
export interface SeguimientoPublico {
  codigo: string;
  pedido: string;
  caja: { n: number; de: number } | null;
  cajas: number;
  estado: Estado;
  dia: string;
  enviadoEn: string | null;
  entregadoEn: string | null;
}

/** Resultado del buscador de paquetes de cualquier agencia (Track.Global). */
export interface Paquete {
  numero: string;
  encontrado: boolean;
  estado: 'entregado' | 'en_transito' | 'sin_datos';
  agencias: string[];
  origen: string | null;
  destino: string | null;
  dias: number | null;
  eventos: { fecha: string | null; descripcion: string; lugar: string; agencia: string | null }[];
  consultadoEn: string;
  deCache?: boolean;
}

export interface FiltroPedidos {
  desde?: string;
  hasta?: string;
  estado?: string;
  q?: string;
}

const params = (o: object) => {
  let p = new HttpParams();
  for (const [k, v] of Object.entries(o)) if (v) p = p.set(k, String(v));
  return p;
};

@Injectable({ providedIn: 'root' })
export class ApiService {
  private http = inject(HttpClient);

  buscarClientes(q: string) {
    return this.http.get<Cliente[]>('/api/clientes', { params: params({ q }) });
  }

  pedidos(filtro: FiltroPedidos) {
    return firstValueFrom(this.http.get<Pedido[]>('/api/pedidos', { params: params(filtro) }));
  }
  exportarCsv(desde?: string, hasta?: string) {
    return firstValueFrom(this.http.get('/api/pedidos/exportar', {
      params: params({ desde, hasta }), responseType: 'blob', observe: 'response',
    }));
  }
  pedidosPorIds(ids: string[]) {
    return firstValueFrom(this.http.get<Pedido[]>('/api/pedidos', { params: params({ ids: ids.join(',') }) }));
  }
  pedido(id: string) {
    return firstValueFrom(this.http.get<Pedido>(`/api/pedidos/${id}`));
  }
  crearPedido(datos: DatosPedido) {
    return firstValueFrom(this.http.post<Pedido>('/api/pedidos', datos));
  }
  editarPedido(id: string, datos: DatosPedido) {
    return firstValueFrom(this.http.put<Pedido>(`/api/pedidos/${id}`, datos));
  }
  buscarPaquete(numero: string) {
    return firstValueFrom(this.http.get<Paquete>(`/api/paquetes/${encodeURIComponent(numero)}`));
  }
  seguimiento(codigo: string) {
    return firstValueFrom(this.http.get<SeguimientoPublico>(`/api/seguimiento/${encodeURIComponent(codigo)}`));
  }
  eliminarPedido(id: string) {
    return firstValueFrom(this.http.delete<{ ok: boolean; codigo: string }>(`/api/pedidos/${id}`));
  }
  cambiarEstado(id: string, estado: Estado, nota?: string, tipo?: string) {
    return firstValueFrom(this.http.patch<Pedido>(`/api/pedidos/${id}/estado`, { estado, nota, tipo }));
  }

  candidatos() {
    return firstValueFrom(this.http.get<Pedido[]>('/api/entregas/candidatos'));
  }
  entregas() {
    return firstValueFrom(this.http.get<Entrega[]>('/api/entregas'));
  }
  entrega(id: string) {
    return firstValueFrom(this.http.get<Entrega>(`/api/entregas/${id}`));
  }
  crearEntrega(pedidoIds: string[]) {
    return firstValueFrom(this.http.post<Entrega>('/api/entregas', { pedidoIds }));
  }
  escanear(id: string, codigo: string) {
    return firstValueFrom(this.http.post<ResultadoEscaneo>(`/api/entregas/${id}/escaneos`, { codigo }));
  }
}
