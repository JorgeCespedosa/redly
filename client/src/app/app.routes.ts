import { Routes } from '@angular/router';
import { requiereLogin } from './core/interceptores';

// Cada pantalla se carga solo cuando se abre (va mejor con conexión lenta).
export const routes: Routes = [
  { path: 'entrar', loadComponent: () => import('./pages/login/login').then((m) => m.Login) },
  {
    path: '',
    canActivate: [requiereLogin],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'pedidos' },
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
