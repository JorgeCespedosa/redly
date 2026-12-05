import { Component, computed, inject } from '@angular/core';
import { AvisosService, TiposAviso } from '../core/avisos.service';
import { FavoritosService } from '../core/favoritos.service';

/** Panel para activar los avisos de gol/tarjetas de los equipos favoritos. */
@Component({
  selector: 'app-panel-avisos',
  template: `
    @switch (avisos.estado()) {
      @case ('apagado') {
        <div class="panel">
          <span class="icono" aria-hidden="true">🔔</span>
          <div class="texto">
            <strong>Avisos de tus equipos</strong>
            <span>{{ hayEquipos() ? 'Goles, tarjetas y resultado final en el móvil, al momento.' : 'Sigue a un equipo con ☆ y te avisamos de sus goles.' }}</span>
          </div>
          <button type="button" class="boton-principal" [disabled]="!hayEquipos()" (click)="avisos.activar()">Activar</button>
        </div>
      }
      @case ('activo') {
        <div class="panel activo">
          <span class="icono" aria-hidden="true">🔔</span>
          <div class="texto">
            <strong>Avisos activados</strong>
            <span>{{ resumenEquipos() }}</span>
            <div class="tipos">
              @for (t of opciones; track t.clave) {
                <label><input type="checkbox" [checked]="avisos.tipos()[t.clave]" (change)="cambiar(t.clave, $event)" /> {{ t.nombre }}</label>
              }
            </div>
          </div>
          <div class="acciones">
            <button type="button" class="apagar" (click)="avisos.probar()">Probar</button>
            <button type="button" class="apagar" (click)="avisos.desactivar()">Quitar</button>
          </div>
        </div>
      }
      @case ('no-disponible') {
        @if (avisos.error()) { <p class="nota">🔕 Este navegador no admite avisos. Prueba con Chrome en Android o con Redly instalado en la pantalla de inicio.</p> }
      }
      @case ('bloqueado') {
        <p class="nota">🔕 Las notificaciones de Redly están bloqueadas. Permítelas en los ajustes del navegador para recibir avisos de gol.</p>
      }
      @case ('ios-instalar') {
        <p class="nota">🔔 En iPhone, para recibir avisos de gol añade Redly a la pantalla de inicio (Compartir → «Añadir a pantalla de inicio») y ábrelo desde ahí.</p>
      }
    }
    @if (avisos.error()) { <p class="aviso-error">{{ avisos.error() }}</p> }
    @if (avisos.mensaje()) { <p class="aviso-ok">{{ avisos.mensaje() }}</p> }
  `,
  styles: `
    :host { display: block; }
    .panel { display: flex; align-items: center; gap: 12px; padding: 12px 14px; margin-bottom: 12px; border-radius: 14px;
      background: var(--papel); box-shadow: var(--sombra); border: 1px solid var(--linea); }
    .panel.activo { align-items: flex-start; }
    .icono { font-size: 1.3rem; }
    .texto { flex: 1; min-width: 0; display: grid; gap: 2px; }
    .texto strong { font-size: 0.92rem; }
    .texto span { font-size: 0.8rem; color: var(--suave); }
    .boton-principal { background: var(--rojo); border-color: var(--rojo); color: #fff; }
    .boton-principal:disabled { opacity: 0.45; }
    .apagar { min-height: 28px; padding: 0 10px; font-size: 0.78rem; }
    .tipos { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 6px; font-size: 0.8rem; }
    .tipos label { display: inline-flex; align-items: center; gap: 5px; cursor: pointer; }
    .tipos input { accent-color: var(--rojo); width: 15px; height: 15px; margin: 0; }
    .acciones { display: grid; gap: 6px; }
    .aviso-error, .aviso-ok { margin: -4px 0 12px; font-size: 0.8rem; padding: 8px 12px; border-radius: 10px; }
    .aviso-error { background: var(--error-fondo); color: var(--rojo); }
    .aviso-ok { background: rgba(31, 157, 85, 0.12); color: #1f9d55; }
    .nota { margin: 0 0 12px; font-size: 0.8rem; color: var(--suave); text-align: center; }
  `,
})
export class PanelAvisos {
  avisos = inject(AvisosService);
  private favoritos = inject(FavoritosService);
  hayEquipos = computed(() => this.favoritos.lista().length > 0);
  resumenEquipos = computed(() => {
    const l = this.favoritos.lista();
    if (!l.length) return 'Sigue a un equipo con ☆ para recibir sus avisos.';
    const nombres = l.slice(0, 3).map((e) => e.nombre).join(', ');
    return l.length > 3 ? `${nombres} y ${l.length - 3} más` : nombres;
  });
  opciones: { clave: keyof TiposAviso; nombre: string }[] = [
    { clave: 'goles', nombre: 'Goles' },
    { clave: 'rojas', nombre: 'Rojas' },
    { clave: 'amarillas', nombre: 'Amarillas' },
    { clave: 'inicioFinal', nombre: 'Inicio y final' },
  ];
  cambiar(t: keyof TiposAviso, e: Event) {
    this.avisos.cambiarTipo(t, (e.target as HTMLInputElement).checked);
  }
}
