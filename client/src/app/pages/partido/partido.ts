import { Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Alineaciones, ApiService, Estadisticas, FichaPartido, Incidencia } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Escudo } from '../../shared/escudo';
import { hace, haEmpezado, hora, marcadorEstado } from '../../shared/formato';

type Pestana = 'resumen' | 'estadisticas' | 'alineaciones';

/** Ficha de un partido: marcador, goles/tarjetas/cambios, estadísticas y alineaciones. */
@Component({
  selector: 'app-partido',
  imports: [RouterLink, Escudo],
  templateUrl: './partido.html',
  styleUrl: './partido.css',
})
export class Partido implements OnInit, OnDestroy {
  id = input.required<string>();
  private api = inject(ApiService);

  ficha = signal<FichaPartido | null>(null);
  stats = signal<Estadisticas | null>(null);
  lineas = signal<Alineaciones | null>(null);
  cargando = signal(true);
  cargandoPestana = signal(false);
  error = signal('');
  errorPestana = signal('');
  pestana = signal<Pestana>('resumen');
  ahora = signal(Date.now());
  hace = hace;
  hora = hora;
  private reloj?: ReturnType<typeof setInterval>;
  private refresco?: ReturnType<typeof setInterval>;

  p = computed(() => this.ficha()?.partido ?? null);
  vivo = computed(() => this.p()?.estado === 'inprogress');
  estado = computed(() => (this.p() ? marcadorEstado(this.p()!, this.ahora()) : null));
  empezado = computed(() => (this.p() ? haEmpezado(this.p()!) : false));
  fecha = computed(() => {
    const ms = this.p()?.inicio;
    return ms ? new Date(ms).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Madrid' }) : '';
  });

  // Goles de cada equipo para el resumen bajo el marcador.
  goleadores = computed(() => {
    const goles = (this.ficha()?.incidencias ?? []).filter((i) => i.tipo === 'goal');
    const linea = (i: Incidencia) => `${i.jugador ?? 'Gol'} ${this.minuto(i)}${i.clase === 'penalty' ? ' (p)' : i.clase === 'ownGoal' ? ' (p.p.)' : ''}`;
    return {
      local: goles.filter((i) => i.local).reverse().map(linea),
      visitante: goles.filter((i) => i.local === false).reverse().map(linea),
    };
  });

  // Línea de tiempo: de lo más reciente a lo más antiguo, sin los marcadores de periodo vacíos.
  eventos = computed(() => (this.ficha()?.incidencias ?? []).filter((i) =>
    ['goal', 'card', 'substitution', 'period', 'varDecision', 'inGamePenalty'].includes(i.tipo)));

  ngOnInit() {
    this.cargar();
    this.reloj = setInterval(() => this.ahora.set(Date.now()), 30_000);
    this.refresco = setInterval(() => {
      if (this.vivo() && !document.hidden) {
        this.cargar(true);
        if (this.pestana() === 'estadisticas') this.cargarEstadisticas();
      }
    }, 60_000);
  }

  ngOnDestroy() {
    clearInterval(this.reloj);
    clearInterval(this.refresco);
  }

  async cargar(silencioso = false) {
    if (!silencioso) this.cargando.set(true);
    try {
      this.ficha.set(await this.api.partido(Number(this.id())));
      this.error.set('');
    } catch (e) {
      if (!silencioso) this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
      this.ahora.set(Date.now());
    }
  }

  async elegir(p: Pestana) {
    this.pestana.set(p);
    this.errorPestana.set('');
    if (p === 'estadisticas' && !this.stats()) await this.cargarEstadisticas();
    if (p === 'alineaciones' && !this.lineas()) {
      this.cargandoPestana.set(true);
      try {
        this.lineas.set(await this.api.alineaciones(Number(this.id()), this.vivo()));
      } catch (e) {
        this.errorPestana.set(mensajeError(e));
      } finally {
        this.cargandoPestana.set(false);
      }
    }
  }

  private async cargarEstadisticas() {
    this.cargandoPestana.set(!this.stats());
    try {
      this.stats.set(await this.api.estadisticas(Number(this.id()), this.vivo()));
    } catch (e) {
      this.errorPestana.set(mensajeError(e));
    } finally {
      this.cargandoPestana.set(false);
    }
  }

  minuto(i: Incidencia) {
    if (i.minuto == null) return '';
    return i.añadido ? `${i.minuto}+${i.añadido}'` : `${i.minuto}'`;
  }

  // Ancho de cada barra de estadísticas (en %).
  parte(a: number, b: number) {
    const t = a + b;
    return t > 0 ? Math.round((a / t) * 100) : 50;
  }

  posicion(p: string) {
    return ({ G: 'POR', D: 'DEF', M: 'MED', F: 'DEL' } as Record<string, string>)[p] ?? p;
  }

  textoPeriodo(i: Incidencia) {
    const t = (i.texto || '').toUpperCase();
    if (t === 'HT') return 'Descanso';
    if (t === 'FT') return 'Final del partido';
    if (t === 'AET') return 'Final de la prórroga';
    if (t === 'AP') return 'Final de los penaltis';
    return i.texto || '';
  }
}
