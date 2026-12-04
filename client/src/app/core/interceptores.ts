import { HttpErrorResponse } from '@angular/common/http';

// Mensaje claro para el usuario a partir de un error de la API.
export function mensajeError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'No hay conexión. Comprueba internet y vuelve a probar.';
    if (err.error?.error) return err.error.error;
  }
  return 'Algo ha fallado. Vuelve a probar.';
}
