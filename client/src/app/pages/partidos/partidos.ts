import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, Jornada, PartidoResumen } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { FilaPartido } from '../../shared/fila-partido';
import { fechaCorta, fechaLarga, hace, hoy, sumarDias } from '../../shared/formato';

/** Portada: partidos de un día (hoy por defecto), con los que están en directo arriba. */
@Component({
  selector: 'app-partidos',
  imports: [FilaPartido],
  templateUrl: './partidos.html',
  styleUrl: './partidos.css',
})
export class Partidos implements OnInit, OnDestroy {
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);

  fecha = signal(hoy());
  jornada = signal<Jornada | null>(null);
  cargando = signal(true);
  error = signal('');
  ahora = signal(Date.now());
  filtro = signal<'todos' | 'directo'>('todos');

  fechaLarga = fechaLarga;
  hace = hace;
  private reloj?: ReturnType<typeof setInterval>;
  private refresco?: ReturnType<typeof setInterval>;

  esHoy = computed(() => this.fecha() === hoy());
  dias = computed(() => {
    const base = hoy();
    return [-2, -1, 0, 1, 2, 3].map((n) => {
      const f = sumarDias(base, n);
      return { fecha: f, texto: n === 0 ? 'Hoy' : n === -1 ? 'Ayer' : n === 1 ? 'Mañana' : fechaCorta(f) };
    });
  });

  enDirecto = computed<PartidoResumen[]>(() =>
    (this.jornada()?.competiciones ?? []).flatMap((c) => c.partidos).filter((p) => p.estado === 'inprogress'));

  grupos = computed(() => {
    const c = this.jornada()?.competiciones ?? [];
    if (this.filtro() === 'directo') {
      return c.map((g) => ({ ...g, partidos: g.partidos.filter((p) => p.estado === 'inprogress') })).filter((g) => g.partidos.length);
    }
    return c;
  });

  ngOnInit() {
    const f = this.ruta.snapshot.queryParamMap.get('fecha');
    if (f && /^\d{4}-\d{2}-\d{2}$/.test(f)) this.fecha.set(f);
    this.cargar();
    // El minuto avanza solo; los datos se piden de nuevo cada minuto si hay partidos hoy.
    this.reloj = setInterval(() => this.ahora.set(Date.now()), 30_000);
    this.refresco = setInterval(() => {
      if (this.esHoy() && !document.hidden) this.cargar(true);
    }, 60_000);
  }

  ngOnDestroy() {
    clearInterval(this.reloj);
    clearInterval(this.refresco);
  }

  elegirDia(fecha: string) {
    if (fecha === this.fecha()) return;
    this.fecha.set(fecha);
    this.filtro.set('todos');
    this.router.navigate([], { queryParams: { fecha: fecha === hoy() ? null : fecha }, replaceUrl: true });
    this.cargar();
  }

  async cargar(silencioso = false) {
    if (!silencioso) {
      this.cargando.set(true);
      this.jornada.set(null);
    }
    this.error.set('');
    const pedida = this.fecha();
    try {
      const j = await this.api.partidos(pedida);
      if (pedida === this.fecha()) this.jornada.set(j); // por si se cambió de día mientras cargaba
    } catch (e) {
      if (!silencioso || !this.jornada()) this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
      this.ahora.set(Date.now());
    }
  }
}
