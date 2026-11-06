/**
 * Datos del titular de Redly que exigen el aviso legal (LSSI, art. 10) y la política de privacidad (RGPD, art. 13).
 * Es el ÚNICO sitio donde hay que cambiarlos.
 */
export const TITULAR = {
  /** Nombre y apellidos (autónomo) o razón social (sociedad). */
  nombre: '[PENDIENTE]',
  nif: '[PENDIENTE]',
  domicilio: '[PENDIENTE]',
  email: 'contacto@redly.es',
  /** Solo sociedades: «Inscrita en el Registro Mercantil de …, tomo …, folio …, hoja …». Vacío si es autónomo. */
  registro: '',
};

/** Fecha de la última revisión de los textos legales. */
export const ACTUALIZADO = '6 de noviembre de 2026';
