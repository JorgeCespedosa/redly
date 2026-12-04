import { Routes } from '@angular/router';

// Cada pantalla se carga solo cuando se abre.
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/inicio/inicio').then((m) => m.Inicio) },
  { path: 'p/:codigo', loadComponent: () => import('./pages/grupo/grupo').then((m) => m.Grupo) },
  ...(['aviso-legal', 'privacidad', 'cookies'] as const).map((tipo) => ({
    path: tipo, data: { tipo }, loadComponent: () => import('./pages/legal/legal').then((m) => m.Legal),
  })),
  { path: '**', redirectTo: '' },
];
