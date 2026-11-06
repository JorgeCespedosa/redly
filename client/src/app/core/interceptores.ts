import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { catchError, throwError } from 'rxjs';
import { AuthService } from './auth.service';

// Añade el token a cada llamada y, si caduca, vuelve a la pantalla de entrar.
export const tokenInterceptor: HttpInterceptorFn = (req, next) => {
  const auth = inject(AuthService);
  const token = auth.token;
  const peticion = token && req.url.startsWith('/api/')
    ? req.clone({ setHeaders: { Authorization: `Bearer ${token}` } })
    : req;
  return next(peticion).pipe(
    catchError((err: HttpErrorResponse) => {
      if (err.status === 401 && !req.url.includes('/api/auth/')) auth.salir();
      return throwError(() => err);
    }),
  );
};

export const requiereLogin: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.conectado() ? true : inject(Router).createUrlTree(['/entrar']);
};

// Si ya has entrado, la pantalla de login te lleva directamente a los pedidos.
export const soloInvitados: CanActivateFn = () => {
  const auth = inject(AuthService);
  return auth.conectado() ? inject(Router).createUrlTree(['/pedidos']) : true;
};

// Mensaje claro para el usuario a partir de un error de la API.
export function mensajeError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'No hay conexión con el servidor. Comprueba internet y vuelve a probar.';
    if (err.error?.error) return err.error.error;
  }
  return 'Algo ha fallado. Vuelve a probar.';
}
