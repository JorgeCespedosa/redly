import { Component, ElementRef, OnDestroy, input, output, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import type { IScannerControls } from '@zxing/browser';

export interface ResultadoLectura {
  texto: string;
  ok: boolean;
}

/**
 * Lee códigos de caja (261105-K7Q4-1) de tres formas:
 *  - con la cámara del móvil (botón «Escanear con la cámara», necesita HTTPS),
 *  - con un lector USB/Bluetooth, que «escribe» el código en la casilla y pulsa Intro,
 *  - escribiéndolo a mano.
 * Emite cada código leído; quien lo usa decide qué hacer y devuelve el resultado para mostrarlo.
 */
@Component({
  selector: 'app-lector',
  imports: [FormsModule],
  template: `
    <div class="fila-lector">
      <button type="button" [class.principal]="destacado()" (click)="abrirCamara()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 8v8M11 8v8M14 8v8M17 8v8"/>
        </svg>
        {{ soloCamara() ? 'Escanear' : 'Escanear con la cámara' }}
      </button>
      @if (!soloCamara()) {
        <form class="manual" (ngSubmit)="enviarManual()">
          <input name="codigo" [(ngModel)]="manual" autocomplete="off" autocapitalize="characters"
                 placeholder="o escribe el código / usa el lector" aria-label="Código de caja" />
          <button type="submit">OK</button>
        </form>
      }
    </div>
    @if (resultado(); as r) {
      <p class="resultado" [class.mal]="!r.ok">{{ r.texto }}</p>
    }

    @if (abierta()) {
      <div class="capa" role="dialog" aria-label="Escáner">
        <video #video playsinline muted autoplay></video>
        <div class="guia"></div>
        <div class="arriba">
          <span>{{ estado() }}</span>
          <button type="button" class="cerrar" (click)="cerrarCamara()">Cerrar</button>
        </div>
        @if (resultado(); as r) {
          <p class="aviso" [class.mal]="!r.ok">{{ r.texto }}</p>
        }
      </div>
    }
  `,
  styles: `
    :host { display: block; }
    .fila-lector { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
    .manual { display: flex; gap: 8px; flex: 1 1 240px; }
    .manual input { text-transform: uppercase; }
    .manual input::placeholder { text-transform: none; }
    .resultado, .aviso { font-weight: 700; padding: 12px 14px; border-radius: var(--radio); background: var(--exito-fondo); color: var(--exito); margin: 12px 0 0; }
    .resultado.mal, .aviso.mal { background: var(--error-fondo); color: var(--rojo); }
    .capa { position: fixed; inset: 0; z-index: 100; background: #000; }
    .capa video { width: 100%; height: 100%; object-fit: cover; }
    .guia { position: absolute; left: 8%; right: 8%; top: 50%; height: 0; border-top: 3px solid #f33; box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.25); }
    .arriba { position: absolute; top: 0; left: 0; right: 0; display: flex; justify-content: space-between; align-items: center;
      gap: 10px; padding: 12px; color: #fff; background: rgba(0, 0, 0, 0.55); font-weight: 600; }
    .cerrar { background: #fff; color: #000; }
    .aviso { position: absolute; left: 12px; right: 12px; bottom: 24px; font-size: 1.2rem; text-align: center; margin: 0; }
  `,
})
export class Lector implements OnDestroy {
  /** Resultado de la última lectura, para mostrarlo (lo pone el componente que usa el lector). */
  resultado = input<ResultadoLectura | null>(null);
  /** Solo el botón de la cámara, sin casilla para escribir (cuando la pantalla ya tiene un buscador). */
  soloCamara = input(false);
  /** Botón de la cámara como acción principal de la pantalla. */
  destacado = input(false);
  leido = output<string>();

  private video = viewChild<ElementRef<HTMLVideoElement>>('video');
  private controles: IScannerControls | null = null;
  private ultimo = { codigo: '', hora: 0 };

  abierta = signal(false);
  estado = signal('');
  manual = '';

  enviarManual() {
    const codigo = this.manual.trim().toUpperCase();
    this.manual = '';
    if (codigo) this.leido.emit(codigo);
  }

  async abrirCamara() {
    if (!navigator.mediaDevices?.getUserMedia) {
      alert('Este navegador no deja usar la cámara aquí. Hace falta abrir la app con https:// (en Render funciona).');
      return;
    }
    this.abierta.set(true);
    this.estado.set('Abriendo la cámara…');
    try {
      // La librería solo se descarga la primera vez que se usa la cámara.
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import('@zxing/browser'), import('@zxing/library'),
      ]);
      const pistas = new Map<number, unknown>([
        [DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.CODE_128]],
        [DecodeHintType.TRY_HARDER, true],
      ]);
      const lector = new BrowserMultiFormatReader(pistas as never, { delayBetweenScanAttempts: 150 });
      // Espera a que Angular pinte el <video>.
      for (let i = 0; i < 20 && !this.video(); i++) await new Promise((r) => setTimeout(r, 50));
      const video = this.video()?.nativeElement;
      if (!video || !this.abierta()) return;
      this.controles = await lector.decodeFromConstraints(
        { video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } },
        video,
        (res) => { if (res) this.alLeer(res.getText()); },
      );
      this.estado.set('Apunta la línea roja al código de barras');
    } catch (e) {
      this.cerrarCamara();
      const nombre = (e as { name?: string })?.name;
      alert(nombre === 'NotAllowedError'
        ? 'No se ha dado permiso para usar la cámara. Actívalo en los ajustes del navegador.'
        : 'No se ha podido abrir la cámara.');
    }
  }

  private alLeer(texto: string) {
    const codigo = texto.trim().toUpperCase();
    const ahora = Date.now();
    // La cámara lee la misma caja muchas veces por segundo: se ignora si se repite en 3 s.
    if (codigo === this.ultimo.codigo && ahora - this.ultimo.hora < 3000) return;
    this.ultimo = { codigo, hora: ahora };
    this.leido.emit(codigo);
  }

  cerrarCamara() {
    this.controles?.stop();
    this.controles = null;
    this.abierta.set(false);
  }

  ngOnDestroy() {
    this.cerrarCamara();
  }
}

/** Pitido y vibración para saber sin mirar si la caja está bien o mal. */
export function avisar(ok: boolean) {
  try {
    navigator.vibrate?.(ok ? 80 : [250, 100, 250]);
    const ctx = new AudioContext();
    const osc = ctx.createOscillator();
    osc.frequency.value = ok ? 1200 : 300;
    osc.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + (ok ? 0.12 : 0.5));
    osc.onended = () => ctx.close();
  } catch { /* sin sonido: no pasa nada */ }
}
