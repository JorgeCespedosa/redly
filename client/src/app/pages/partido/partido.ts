import { Estrella } from '../../shared/estrella';
import { Component, OnDestroy, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterLink } from '@angular/router';
import { Alineaciones, ApiService, Estadisticas, FichaPartido, Incidencia, Jugador } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Escudo, colorEquipo, esClaro, textoSobre } from '../../shared/escudo';
import { Insignia } from '../../shared/insignia';
import { diaDe, etiquetaDia, hace, haEmpezado, hora, marcadorEstado } from '../../shared/formato';

type Pestana = 'resumen' | 'estadisticas' | 'alineaciones';

interface Ficha { jugador: Jugador; x: number; y: number }

// Coloca a los titulares en su mitad del campo según la formación ("4-3-3" -> 1, 4, 3, 3 por líneas).
// local = true: de la portería de arriba hacia el centro; false: de la de abajo hacia el centro.
function colocar(titulares: Jugador[], formacion: string | null, local: boolean): Ficha[] | null {
  const lineas = (formacion || '').split('-').map(Number).filter((n) => n > 0);
  if (!lineas.length || lineas.reduce((a, b) => a + b, 0) !== titulares.length - 1) return null;
  const filas = [1, ...lineas];
  const fichas: Ficha[] = [];
  let i = 0;
  filas.forEach((n, f) => {
    const y = 6 + (f * 38) / (filas.length - 1); // 6 % (portería) … 44 % (cerca del centro)
    for (let j = 0; j < n; j++) {
      const x = ((j + 1) * 100) / (n + 1);
      fichas.push({ jugador: titulares[i++], x: local ? x : 100 - x, y: local ? y : 100 - y });
    }
  });
  return fichas;
}

// En el campo: el nombre corto si cabe ("De Jong", "Vinícius Jr."); si no, el último apellido.
function apellido(n: string): string {
  const sinInicial = n.replace(/^\p{Lu}\.\s*/u, '');
  if (sinInicial.length <= 13) return sinInicial;
  const palabras = sinInicial.split(' ').filter((p) => !/^(jr\.?|junior|sr\.?)$/i.test(p));
  return palabras[palabras.length - 1] || sinInicial;
}

/** Ficha de un partido: marcador, goles/tarjetas/cambios, estadísticas y alineaciones. */
@Component({
  selector: 'app-partido',
  imports: [RouterLink, Escudo, Insignia, Estrella],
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
  // "Hoy", "Mañana" o "sáb 5 dic" para un partido que aún no ha empezado.
  diaPartido = computed(() => {
    const ms = this.p()?.inicio;
    if (!ms) return 'Por empezar';
    const e = etiquetaDia(diaDe(ms));
    return e.charAt(0).toUpperCase() + e.slice(1);
  });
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

  // Colores de cada equipo (barras de estadísticas y dorsales en el campo).
  colorLocal = computed(() => (this.p() ? colorEquipo(this.p()!.local) : '#12151c'));
  colorVisitante = computed(() => {
    if (!this.p()) return '#cc0a1e';
    const v = colorEquipo(this.p()!.visitante);
    // Si los dos equipos tienen casi el mismo color, el visitante va en rojo Redly para distinguirlos.
    return v.toLowerCase() === this.colorLocal().toLowerCase() ? '#cc0a1e' : v;
  });
  // Barras de estadísticas: un color muy claro (p. ej. blanco) no se vería, así que pasa a tinta oscura.
  barraLocal = computed(() => (esClaro(this.colorLocal()) ? '#6e6e78' : this.colorLocal()));
  barraVisitante = computed(() => {
    const v = esClaro(this.colorVisitante()) ? '#6e6e78' : this.colorVisitante();
    return v.toLowerCase() === this.barraLocal().toLowerCase() ? '#cc0a1e' : v;
  });
  textoSobre = textoSobre;
  esClaro = esClaro;
  apellido = apellido;

  campo = computed(() => {
    const l = this.lineas();
    if (!l) return null;
    const local = colocar(l.local.titulares, l.local.formacion, true);
    const visitante = colocar(l.visitante.titulares, l.visitante.formacion, false);
    return local && visitante ? { local, visitante } : null;
  });

  // Línea de tiempo: de lo más reciente a lo más antiguo, sin los marcadores de periodo vacíos.
  eventos = computed(() => (this.ficha()?.incidencias ?? []).filter((i) =>
    ['goal', 'card', 'substitution', 'period', 'varDecision', 'inGamePenalty'].includes(i.tipo)));

  private titulo = inject(Title);
  constructor() {
    // Título de la pestaña del navegador: "Real Madrid 1-0 Atlético · Redly".
    effect(() => {
      const p = this.p();
      if (!p) return;
      const centro = this.empezado() ? ` ${p.golesLocal}-${p.golesVisitante} ` : ' - ';
      this.titulo.setTitle(`${this.vivo() ? '🔴 ' : ''}${p.local.nombre}${centro}${p.visitante.nombre} · Redly`);
    });
  }

  ngOnInit() {
    this.cargar();
    this.cargarTv();
    this.reloj = setInterval(() => this.ahora.set(Date.now()), 30_000);
    this.refresco = setInterval(() => {
      if (this.vivo() && !document.hidden) {
        this.cargar(true);
        if (this.pestana() === 'estadisticas') this.cargarEstadisticas();
      }
    }, 30_000);
  }

  ngOnDestroy() {
    clearInterval(this.reloj);
    clearInterval(this.refresco);
  }

  /** Comparte el marcador (menú del móvil) o copia el enlace si el navegador no puede. */
  copiado = signal(false);
  async compartir() {
    const p = this.p();
    if (!p) return;
    const marcador = this.empezado() ? `${p.local.nombre} ${p.golesLocal}-${p.golesVisitante} ${p.visitante.nombre}` : `${p.local.nombre} - ${p.visitante.nombre}`;
    const texto = this.vivo() ? `🔴 ${marcador} (en directo)` : marcador;
    const url = location.href;
    try {
      if (navigator.share) { await navigator.share({ title: 'Redly', text: texto, url }); return; }
      await navigator.clipboard.writeText(`${texto} · ${url}`);
      this.copiado.set(true);
      setTimeout(() => this.copiado.set(false), 2500);
    } catch { /* cancelado */ }
  }

  /** Canales de TV en España (si se saben). Se pide una vez al abrir el partido. */
  canales = signal<string[]>([]);
  private async cargarTv() {
    try {
      const r = await this.api.tv(Number(this.id()));
      this.canales.set([...new Set(r.canales.map((c) => c.nombre))]);
    } catch { /* sin datos de TV: no se enseña nada */ }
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
