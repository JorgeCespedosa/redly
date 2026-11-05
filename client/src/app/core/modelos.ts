export type Agencia = 'SEUR' | 'TEISA';
export type Estado = 'pendiente' | 'preparado' | 'entregado_agencia' | 'entregado_cliente' | 'incidencia';

export const AGENCIAS: { valor: Agencia; texto: string }[] = [
  { valor: 'SEUR', texto: 'SEUR' },
  { valor: 'TEISA', texto: 'Teisa' },
];

export const ESTADOS: { valor: Estado; texto: string }[] = [
  { valor: 'pendiente', texto: 'Pendiente' },
  { valor: 'preparado', texto: 'Preparado' },
  { valor: 'entregado_agencia', texto: 'Entregado a agencia' },
  { valor: 'entregado_cliente', texto: 'Entregado al cliente' },
  { valor: 'incidencia', texto: 'Incidencia' },
];

export const textoEstado = (e: Estado) => ESTADOS.find((x) => x.valor === e)?.texto ?? e;
export const textoAgencia = (a: Agencia) => AGENCIAS.find((x) => x.valor === a)?.texto ?? a;

export interface Destinatario {
  nombre: string;
  telefono: string;
  email?: string;
  direccion: string;
  cp: string;
  localidad: string;
  provincia: string;
}

export interface Cliente extends Destinatario {
  _id: string;
}

export interface Caja {
  n: number;
  pesoKg: number;
  codigo: string;
}

export interface Pedido {
  _id: string;
  numero: number;
  codigo: string;
  dia: string;
  clienteId?: string;
  destinatario: Destinatario;
  agencia: Agencia;
  cajas: Caja[];
  totalKg: number;
  contenido: string;
  observaciones: string;
  estado: Estado;
  entregadoAgenciaEn?: string;
  seguimiento?: string;
  incidencia?: { tipo?: string; nota?: string; fecha?: string };
  createdAt: string;
}

export interface Entrega {
  _id: string;
  agencia: Agencia;
  dia: string;
  generadaEn: string;
  generadaPorNombre?: string;
  totales: { pedidos: number; cajas: number; kg: number };
  tieneFoto: boolean;
  pedidos?: Pedido[];
}

// Datos que se imprimen como remitente (letra pequeña) en etiquetas y hojas de entrega.
export const REMITENTE = {
  nombre: 'Juan Fco Gil e Hijos C.B.',
  direccion: 'Calle Escuelas, 2',
  cp: '37750',
  localidad: 'Cespedosa de Tormes',
  provincia: 'Salamanca',
};
