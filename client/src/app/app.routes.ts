import { Routes } from '@angular/router';
import { requiereLogin, soloInvitados } from './core/interceptores';

// Cada pantalla se carga solo cuando se abre (va mejor con conexión lenta).
export const routes: Routes = [
  // Públicas
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/landing/landing').then((m) => m.Landing) },
  { path: 'seguimiento', loadComponent: () => import('./pages/seguimiento/seguimiento').then((m) => m.Seguimiento) },
  { path: 'buscar', loadComponent: () => import('./pages/buscar/buscar').then((m) => m.Buscar) },
  { path: 'entrar', canActivate: [soloInvitados], loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  ...(['aviso-legal', 'privacidad', 'cookies'] as const).map((tipo) => ({
    path: tipo, data: { tipo }, loadComponent: () => import('./pages/legal/legal').then((m) => m.Legal),
  })),

  // La app (con login)
  {
    path: '',
    canActivate: [requiereLogin],
    children: [
      { path: 'pedidos', loadComponent: () => import('./pages/pedidos-lista/pedidos-lista').then((m) => m.PedidosLista) },
      { path: 'pedidos/nuevo', loadComponent: () => import('./pages/pedido-form/pedido-form').then((m) => m.PedidoForm) },
      { path: 'pedidos/:id', loadComponent: () => import('./pages/pedido-detalle/pedido-detalle').then((m) => m.PedidoDetalle) },
      { path: 'incidencias', loadComponent: () => import('./pages/incidencias/incidencias').then((m) => m.Incidencias) },
      { path: 'pedidos/:id/editar', loadComponent: () => import('./pages/pedido-form/pedido-form').then((m) => m.PedidoForm) },
      { path: 'etiquetas', loadComponent: () => import('./pages/etiquetas/etiquetas').then((m) => m.Etiquetas) },
      { path: 'entregas', loadComponent: () => import('./pages/entregas/entregas').then((m) => m.Entregas) },
      { path: 'entregas/nueva', loadComponent: () => import('./pages/entrega-nueva/entrega-nueva').then((m) => m.EntregaNueva) },
      { path: 'entregas/:id', loadComponent: () => import('./pages/hoja-entrega/hoja-entrega').then((m) => m.HojaEntrega) },
    ],
  },
  { path: '**', redirectTo: '' },
];

/** Rutas públicas: llevan su propia cabecera (la de la web), no la de la app. */
export const esRutaPublica = (url: string) => {
  const ruta = url.split(/[?#]/)[0];
  return ruta === '/' || ruta === ''
    || ['/seguimiento', '/buscar', '/entrar', '/aviso-legal', '/privacidad', '/cookies'].some((p) => ruta.startsWith(p));
};
