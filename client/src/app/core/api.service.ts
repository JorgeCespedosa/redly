import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { Agencia, Cliente, Destinatario, Entrega, Estado, Pedido } from './modelos';

export interface DatosPedido {
  clienteId?: string | null;
  destinatario: Destinatario;
  agencia: Agencia;
  pesos: string[];
  contenido: string;
  observaciones: string;
}

export interface FiltroPedidos {
  desde?: string;
  hasta?: string;
  agencia?: string;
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
  cambiarEstado(id: string, estado: Estado, nota?: string) {
    return firstValueFrom(this.http.patch<Pedido>(`/api/pedidos/${id}/estado`, { estado, nota }));
  }

  candidatos(agencia: Agencia) {
    return firstValueFrom(this.http.get<Pedido[]>('/api/entregas/candidatos', { params: params({ agencia }) }));
  }
  entregas() {
    return firstValueFrom(this.http.get<Entrega[]>('/api/entregas'));
  }
  entrega(id: string) {
    return firstValueFrom(this.http.get<Entrega>(`/api/entregas/${id}`));
  }
  crearEntrega(agencia: Agencia, pedidoIds: string[]) {
    return firstValueFrom(this.http.post<Entrega>('/api/entregas', { agencia, pedidoIds }));
  }
  subirFoto(id: string, foto: Blob) {
    return firstValueFrom(this.http.put(`/api/entregas/${id}/foto`, foto, {
      headers: { 'Content-Type': foto.type || 'image/jpeg' },
    }));
  }
  foto(id: string) {
    return firstValueFrom(this.http.get(`/api/entregas/${id}/foto`, { responseType: 'blob' }));
  }
}
