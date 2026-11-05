export type Estado = 'pendiente' | 'preparado' | 'entregado_agencia' | 'entregado_cliente' | 'incidencia';

// «Enviado» = entregado al transportista; «Entregado» = ha llegado al cliente.
export const ESTADOS: { valor: Estado; texto: string }[] = [
  { valor: 'pendiente', texto: 'Pendiente' },
  { valor: 'preparado', texto: 'Preparado' },
  { valor: 'entregado_agencia', texto: 'Enviado' },
  { valor: 'entregado_cliente', texto: 'Entregado' },
  { valor: 'incidencia', texto: 'Incidencia' },
];

export type TipoIncidencia = 'no_llegado' | 'caja_abierta' | 'peso_distinto' | 'otro';

export const TIPOS_INCIDENCIA: { valor: TipoIncidencia; texto: string }[] = [
  { valor: 'no_llegado', texto: 'No ha llegado' },
  { valor: 'caja_abierta', texto: 'Caja abierta o dañada' },
  { valor: 'peso_distinto', texto: 'Peso distinto' },
  { valor: 'otro', texto: 'Otro' },
];

export const textoIncidencia = (t?: string) => TIPOS_INCIDENCIA.find((x) => x.valor === t)?.texto ?? 'Otro';

export const textoEstado = (e: Estado) => ESTADOS.find((x) => x.valor === e)?.texto ?? e;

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
  cajas: Caja[];
  totalKg: number;
  contenido: string;
  observaciones: string;
  estado: Estado;
  entregaId?: string;
  entregadoAgenciaEn?: string;
  seguimiento?: string;
  incidencia?: { tipo?: TipoIncidencia; nota?: string; fecha?: string };
  historial?: { estado: Estado; fecha: string; usuarioNombre?: string; nota?: string }[];
  createdAt: string;
}

export interface Entrega {
  _id: string;
  dia: string;
  generadaEn: string;
  generadaPorNombre?: string;
  totales: { pedidos: number; cajas: number; kg: number };
  cajasEscaneadas: { codigo: string; fecha: string; usuarioNombre?: string }[];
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
