import { Injectable, computed, effect, inject, signal } from '@angular/core';
import { FavoritosService } from './favoritos.service';

const CLAVE_TIPOS = 'redly-avisos-tipos';

export interface TiposAviso { goles: boolean; rojas: boolean; amarillas: boolean; inicioFinal: boolean }
const POR_DEFECTO: TiposAviso = { goles: true, rojas: true, amarillas: false, inicioFinal: true };

type Estado = 'cargando' | 'no-disponible' | 'ios-instalar' | 'bloqueado' | 'apagado' | 'activo';

/**
 * Avisos en el móvil (Web Push) de los equipos favoritos: goles, tarjetas, inicio y final.
 * La suscripción se guarda en el servidor con la lista de equipos; si cambian los favoritos, se actualiza sola.
 */
@Injectable({ providedIn: 'root' })
export class AvisosService {
  private favoritos = inject(FavoritosService);
  readonly estado = signal<Estado>('cargando');
  readonly tipos = signal<TiposAviso>(this.leerTipos());
  readonly activo = computed(() => this.estado() === 'activo');
  /** Último problema, para enseñarlo en el panel (en vez de esconderlo). */
  readonly error = signal('');
  readonly mensaje = signal('');
  private registro?: ServiceWorkerRegistration;
  private clave?: string;

  constructor() {
    this.preparar();
    // Si cambian los favoritos o los tipos con los avisos puestos, se avisa al servidor.
    effect(() => {
      const ids = this.favoritos.lista().map((e) => e.id);
      const tipos = this.tipos();
      if (this.estado() === 'activo') this.guardar(ids, tipos);
    });
  }

  private async preparar() {
    const soporta = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const instalada = matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
    if (!soporta) return this.estado.set(ios && !instalada ? 'ios-instalar' : 'no-disponible');
    try {
      const r = await fetch('/api/avisos/clave');
      if (!r.ok) return this.estado.set('no-disponible');
      this.clave = (await r.json()).clave;
      this.registro = await navigator.serviceWorker.register('/sw.js');
      if (Notification.permission === 'denied') return this.estado.set('bloqueado');
      const sus = await this.registro.pushManager.getSubscription();
      this.estado.set(sus ? 'activo' : 'apagado');
    } catch (e) {
      this.error.set(`Avisos no disponibles: ${(e as Error)?.message || e}`);
      this.estado.set('no-disponible');
    }
  }

  async activar() {
    if (!this.registro || !this.clave) return;
    const permiso = await Notification.requestPermission();
    if (permiso !== 'granted') return this.estado.set(permiso === 'denied' ? 'bloqueado' : 'apagado');
    this.error.set('');
    try {
      await navigator.serviceWorker.ready;
      await this.registro.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64aBytes(this.clave) });
      this.estado.set('activo'); // el effect manda los equipos al servidor
      await this.guardar(this.favoritos.lista().map((e) => e.id), this.tipos());
      await this.probar();
    } catch (e) {
      this.error.set(`No se pudieron activar los avisos: ${(e as Error)?.message || e}`);
    }
  }

  async desactivar() {
    const sus = await this.registro?.pushManager.getSubscription();
    if (sus) {
      await fetch('/api/avisos/suscripcion', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sus.endpoint }) }).catch(() => {});
      await sus.unsubscribe().catch(() => {});
    }
    this.estado.set('apagado');
  }

  async probar() {
    this.mensaje.set('');
    this.error.set('');
    const sus = await this.registro?.pushManager.getSubscription();
    if (!sus) return this.error.set('Este navegador no tiene los avisos activados.');
    const r = await fetch('/api/avisos/prueba', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ endpoint: sus.endpoint }) }).catch(() => null);
    if (r?.ok) this.mensaje.set('Aviso de prueba enviado. Si no te llega, revisa que el navegador tenga permiso para notificaciones en el móvil.');
    else this.error.set((await r?.json().catch(() => null))?.error || 'No se pudo enviar el aviso de prueba.');
  }

  cambiarTipo(tipo: keyof TiposAviso, valor: boolean) {
    const nuevos = { ...this.tipos(), [tipo]: valor };
    this.tipos.set(nuevos);
    try { localStorage.setItem(CLAVE_TIPOS, JSON.stringify(nuevos)); } catch { /* sin almacenamiento */ }
  }

  private async guardar(equipos: number[], tipos: TiposAviso) {
    const sus = await this.registro?.pushManager.getSubscription();
    if (!sus) return;
    return fetch('/api/avisos/suscripcion', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ suscripcion: sus.toJSON(), equipos, tipos }),
    }).catch(() => {});
  }

  private leerTipos(): TiposAviso {
    try { return { ...POR_DEFECTO, ...JSON.parse(localStorage.getItem(CLAVE_TIPOS) || '{}') }; } catch { return { ...POR_DEFECTO }; }
  }
}

function base64aBytes(b64: string): Uint8Array<ArrayBuffer> {
  const relleno = '='.repeat((4 - (b64.length % 4)) % 4);
  const bin = atob((b64 + relleno).replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}
