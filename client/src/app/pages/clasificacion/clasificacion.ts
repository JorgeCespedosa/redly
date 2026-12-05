import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Title } from '@angular/platform-browser';
import { ApiService, COMPETICIONES, FilaClasificacion, PartidoResumen, RondasCopa, TablaClasificacion } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Escudo } from '../../shared/escudo';
import { FilaPartido } from '../../shared/fila-partido';
import { Insignia } from '../../shared/insignia';
import { Estrella } from '../../shared/estrella';
import { FavoritosService } from '../../core/favoritos.service';
import { diaDe, etiquetaDia, fechaLarga, hace } from '../../shared/formato';

// Color de la franja según la zona que da FootApi (en inglés).
function tipoZona(zona: string | null): string {
  const z = (zona || '').toLowerCase();
  if (!z) return '';
  if (z.includes('relegation')) return z.includes('playoff') ? 'promocion-descenso' : 'descenso';
  if (z.includes('champions')) return 'champions';
  if (z.includes('europa')) return 'europa';
  if (z.includes('conference')) return 'conference';
  if (z.includes('promotion') || z.includes('playoff') || z.includes('knockout')) return 'promocion';
  return 'otra';
}

const NOMBRES_ZONA: Record<string, string> = {
  champions: 'Champions League',
  europa: 'Europa League',
  conference: 'Conference League',
  promocion: 'Ascenso / eliminatorias',
  'promocion-descenso': 'Promoción de descenso',
  descenso: 'Descenso',
};

/** Clasificación de una competición (LaLiga por defecto). */
@Component({
  selector: 'app-clasificacion',
  imports: [RouterLink, Escudo, Insignia, FilaPartido, Estrella],
  templateUrl: './clasificacion.html',
  styleUrl: './clasificacion.css',
})
export class Clasificacion implements OnInit {
  comp = input<string>('laliga');
  private api = inject(ApiService);
  private favoritos = inject(FavoritosService);
  fav = (id: number | null) => this.favoritos.es(id);

  competiciones = COMPETICIONES;
  actual = computed(() => COMPETICIONES.find((c) => c.clave === this.comp()));
  private titulo = inject(Title);
  private ponerTitulo = effect(() => {
    const c = this.actual();
    if (c) this.titulo.setTitle(`${c.copa ? 'Eliminatorias' : 'Clasificación'} ${c.nombre} · Redly`);
  });
  tabla = signal<TablaClasificacion | null>(null);
  copa = signal<RondasCopa | null>(null);
  esCopa = computed(() => !!this.actual()?.copa);
  ahora = signal(Date.now());

  // Partidos de la ronda agrupados por día (en hora de España).
  dias = computed(() => {
    const grupos = new Map<string, PartidoResumen[]>();
    for (const p of this.copa()?.partidos ?? []) {
      const d = p.inicio ? diaDe(p.inicio) : 'sin-fecha';
      if (!grupos.has(d)) grupos.set(d, []);
      grupos.get(d)!.push(p);
    }
    return [...grupos.entries()].map(([dia, partidos]) => {
      const e = dia === 'sin-fecha' ? '' : etiquetaDia(dia);
      return {
        dia,
        titulo: dia === 'sin-fecha' ? 'Fecha por confirmar' : fechaLarga(dia),
        etiqueta: e === 'Hoy' || e === 'Mañana' || e === 'Ayer' ? e : '',
        partidos,
      };
    });
  });
  cargando = signal(true);
  error = signal('');
  hace = hace;
  tipoZona = tipoZona;

  // Leyenda: solo las zonas que aparecen en la tabla.
  leyenda = computed(() => {
    const tipos = new Set((this.tabla()?.tablas ?? []).flatMap((t) => t.filas.map((f) => tipoZona(f.zona))));
    return Object.entries(NOMBRES_ZONA).filter(([k]) => tipos.has(k)).map(([clave, nombre]) => ({ clave, nombre }));
  });

  constructor() {
    // Al cambiar de competición (misma pantalla, otra ruta) se vuelve a cargar.
    effect(() => {
      this.comp();
      this.cargar();
    });
  }

  ngOnInit() {}

  async cargar(ronda?: number) {
    const c = this.comp();
    this.cargando.set(true);
    this.error.set('');
    this.tabla.set(null);
    if (ronda == null) this.copa.set(null);
    try {
      if (this.esCopa()) {
        const r = await this.api.copa(c, ronda);
        if (c === this.comp()) this.copa.set(r);
      } else {
        const t = await this.api.clasificacion(c);
        if (c === this.comp()) this.tabla.set(t);
      }
      this.ahora.set(Date.now());
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  elegirRonda(indice: number) {
    if (indice !== this.copa()?.ronda) this.cargar(indice);
  }

  diferencia(f: FilaClasificacion) {
    const d = f.favor - f.contra;
    return d > 0 ? `+${d}` : `${d}`;
  }
}
