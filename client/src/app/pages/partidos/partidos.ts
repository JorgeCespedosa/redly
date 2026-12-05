import { Component, DestroyRef, OnDestroy, OnInit, afterNextRender, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, COMPETICIONES, Jornada, PAISES, PartidoResumen, TablaClasificacion } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Bandera } from '../../shared/bandera';
import { Escudo } from '../../shared/escudo';
import { FilaPartido } from '../../shared/fila-partido';
import { Insignia } from '../../shared/insignia';
import { FavoritosService } from '../../core/favoritos.service';
import { PanelAvisos } from '../../shared/panel-avisos';
import { diaDe, etiquetaDia, fechaLarga, hace, haEmpezado, hora, hoy, marcadorEstado, sumarDias } from '../../shared/formato';

// Competiciones que se destacan y con qué clasificación enlazan (id de FootApi -> clave).
const CLAVE_COMPETICION: Record<number, string> = { 8: 'laliga', 329: 'copa', 7: 'champions', 54: 'hypermotion', 17: 'premier', 23: 'seriea', 35: 'bundesliga', 34: 'ligue1' };
const DESTACABLES = [8, 7, 329, 679, 54, 17, 23, 35, 34];

/** Portada: partidos de un día y un país, con el partido destacado arriba. */
@Component({
  selector: 'app-partidos',
  imports: [RouterLink, FilaPartido, Escudo, Insignia, Bandera, PanelAvisos],
  templateUrl: './partidos.html',
  styleUrl: './partidos.css',
})
export class Partidos implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);
  private favoritos = inject(FavoritosService);
  private titulo = inject(Title);

  fecha = signal(hoy());
  pais = signal('espana');
  paises = PAISES;
  competiciones = COMPETICIONES;
  jornada = signal<Jornada | null>(null);
  liga = signal<TablaClasificacion | null>(null);
  cargando = signal(true);
  error = signal('');
  ahora = signal(Date.now());
  soloDirecto = signal(false);

  fechaLarga = fechaLarga;
  hace = hace;
  hora = hora;
  private reloj?: ReturnType<typeof setInterval>;
  private refresco?: ReturnType<typeof setInterval>;

  // «Hoy» en España. Es una señal y se revisa cada minuto: si la página sigue abierta a medianoche, cambia de día.
  hoyActual = signal(hoy());
  esHoy = computed(() => this.fecha() === this.hoyActual());
  etiquetaFecha = computed(() => etiquetaDia(this.fecha(), this.hoyActual()));
  etiquetaDestacado = computed(() => {
    const d = this.destacado();
    return d?.inicio ? etiquetaDia(diaDe(d.inicio), this.hoyActual()) : '';
  });

  // Carrusel: tres días antes y cuatro después de hoy.
  dias = computed(() => {
    const base = this.hoyActual();
    return [-3, -2, -1, 0, 1, 2, 3, 4].map((n) => {
      const f = sumarDias(base, n);
      const d = new Date(`${f}T12:00:00Z`);
      const semana = d.toLocaleDateString('es-ES', { weekday: 'short', timeZone: 'UTC' }).replace('.', '');
      return { fecha: f, arriba: n === 0 ? 'Hoy' : n === -1 ? 'Ayer' : n === 1 ? 'Mañana' : semana, numero: d.getUTCDate(),
        mes: d.toLocaleDateString('es-ES', { month: 'short', timeZone: 'UTC' }).replace('.', '') };
    });
  });

  todos = computed(() => (this.jornada()?.competiciones ?? []).flatMap((c) => c.partidos));
  enDirecto = computed<PartidoResumen[]>(() => this.todos().filter((p) => p.estado === 'inprogress'));

  // Partido destacado: de las grandes competiciones, el que está en juego; si no, el próximo; si no, el último.
  destacado = computed<PartidoResumen | null>(() => {
    const grandes = this.todos().filter((p) => DESTACABLES.includes(p.competicion.id ?? -1))
      .sort((a, b) => DESTACABLES.indexOf(a.competicion.id!) - DESTACABLES.indexOf(b.competicion.id!));
    return grandes.find((p) => p.estado === 'inprogress')
      ?? grandes.filter((p) => p.estado === 'notstarted').sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0))[0]
      ?? grandes.find((p) => p.estado === 'finished')
      ?? null;
  });
  estadoDestacado = computed(() => (this.destacado() ? marcadorEstado(this.destacado()!, this.ahora()) : null));
  destacadoEmpezado = computed(() => (this.destacado() ? haEmpezado(this.destacado()!) : false));

  // Partidos de los equipos favoritos de este día y país (salen arriba, aparte).
  deMisEquipos = computed<PartidoResumen[]>(() => {
    const lista = this.todos().filter((p) => this.favoritos.es(p.local.id) || this.favoritos.es(p.visitante.id));
    return (this.soloDirecto() ? lista.filter((p) => p.estado === 'inprogress') : lista)
      .sort((a, b) => (a.inicio ?? 0) - (b.inicio ?? 0));
  });
  hayFavoritos = computed(() => this.favoritos.lista().length > 0);

  grupos = computed(() => {
    const c = this.jornada()?.competiciones ?? [];
    if (!this.soloDirecto()) return c;
    return c.map((g) => ({ ...g, partidos: g.partidos.filter((p) => p.estado === 'inprogress') })).filter((g) => g.partidos.length);
  });

  claveCompeticion = (id: number | null) => (id != null ? CLAVE_COMPETICION[id] : undefined);

  constructor() {
    // El carrusel de días se centra en el día elegido (en el móvil no caben todos).
    afterNextRender(() => this.centrarDia());
  }

  private centrarDia() {
    const activo = document.querySelector<HTMLElement>('.dia.activo');
    const carrusel = activo?.parentElement;
    if (activo && carrusel) carrusel.scrollLeft = activo.offsetLeft - (carrusel.clientWidth - activo.offsetWidth) / 2;
  }

  ngOnInit() {
    this.titulo.setTitle('Redly · Fútbol en directo: resultados, partidos y clasificaciones');
    const q = this.ruta.snapshot.queryParamMap;
    const f = q.get('fecha');
    if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) this.fecha.set(f);
    const p = q.get('pais');
    if (p && PAISES.some((x) => x.clave === p)) this.pais.set(p);
    // «En directo» del menú lleva aquí con ?vivo=1 (puede llegar estando ya en la página).
    this.ruta.queryParamMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((m) => {
      const vivo = m.get('vivo') === '1';
      this.soloDirecto.set(vivo);
      if (vivo && !this.esHoy()) {
        this.fecha.set(hoy());
        this.cargar();
      }
    });
    this.cargar();
    // Clasificación de LaLiga en la columna lateral, solo en pantallas anchas (ahorra cupo en el móvil).
    if (window.matchMedia('(min-width: 1000px)').matches) {
      this.api.clasificacion('laliga').then((t) => this.liga.set(t)).catch(() => {});
    }
    this.reloj = setInterval(() => {
      this.ahora.set(Date.now());
      const nuevoHoy = hoy();
      if (nuevoHoy !== this.hoyActual()) {
        // Ha pasado la medianoche: si estabas viendo «hoy», pasas al nuevo día.
        const estabaEnHoy = this.esHoy();
        this.hoyActual.set(nuevoHoy);
        if (estabaEnHoy) {
          this.fecha.set(nuevoHoy);
          this.actualizarUrl();
          this.cargar();
        }
      }
    }, 30_000);
    // Con partidos en juego se refresca cada 30 s; si no, cada minuto.
    let vuelta = 0;
    this.refresco = setInterval(() => {
      vuelta++;
      if (this.esHoy() && !document.hidden && (this.enDirecto().length || vuelta % 2 === 0)) this.cargar(true);
    }, 30_000);
  }

  ngOnDestroy() {
    clearInterval(this.reloj);
    clearInterval(this.refresco);
  }

  elegirDia(fecha: string) {
    if (fecha === this.fecha()) return;
    this.fecha.set(fecha);
    this.actualizarUrl();
    this.cargar();
  }

  elegirPais(pais: string) {
    if (pais === this.pais()) return;
    this.pais.set(pais);
    this.actualizarUrl();
    this.cargar();
  }

  alternarDirecto() {
    this.soloDirecto.update((v) => !v);
    this.actualizarUrl();
  }

  private actualizarUrl() {
    this.router.navigate([], {
      queryParams: {
        fecha: this.fecha() === this.hoyActual() ? null : this.fecha(),
        pais: this.pais() === 'espana' ? null : this.pais(),
        vivo: this.soloDirecto() ? 1 : null,
      },
      replaceUrl: true,
    });
  }

  async cargar(silencioso = false) {
    if (!silencioso) {
      this.cargando.set(true);
      this.jornada.set(null);
    }
    this.error.set('');
    const pedida = this.fecha();
    const pais = this.pais();
    try {
      const j = await this.api.partidos(pedida, pais);
      if (pedida === this.fecha() && pais === this.pais()) this.jornada.set(j); // por si se cambió mientras cargaba
    } catch (e) {
      if (!silencioso || !this.jornada()) this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
      this.ahora.set(Date.now());
    }
  }
}
