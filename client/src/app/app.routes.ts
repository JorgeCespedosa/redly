import { Routes } from '@angular/router';

// Cada pantalla se carga solo cuando se abre.
export const routes: Routes = [
  { path: '', pathMatch: 'full', loadComponent: () => import('./pages/partidos/partidos').then((m) => m.Partidos) },
  { path: 'partido/:id', loadComponent: () => import('./pages/partido/partido').then((m) => m.Partido) },
  { path: 'equipo/:id', loadComponent: () => import('./pages/equipo/equipo').then((m) => m.EquipoPagina) },
  { path: 'clasificacion', pathMatch: 'full', redirectTo: 'clasificacion/laliga' },
  { path: 'clasificacion/:comp', loadComponent: () => import('./pages/clasificacion/clasificacion').then((m) => m.Clasificacion) },
  ...(['aviso-legal', 'privacidad', 'cookies'] as const).map((tipo) => ({
    path: tipo, data: { tipo }, loadComponent: () => import('./pages/legal/legal').then((m) => m.Legal),
  })),
  { path: '**', redirectTo: '' },
];
