import { Component, OnInit, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ApiService, COMPETICIONES, FilaClasificacion, TablaClasificacion } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { Escudo } from '../../shared/escudo';
import { Insignia } from '../../shared/insignia';
import { hace } from '../../shared/formato';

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
  imports: [RouterLink, Escudo, Insignia],
  templateUrl: './clasificacion.html',
  styleUrl: './clasificacion.css',
})
export class Clasificacion implements OnInit {
  comp = input<string>('laliga');
  private api = inject(ApiService);

  competiciones = COMPETICIONES;
  actual = computed(() => COMPETICIONES.find((c) => c.clave === this.comp()));
  tabla = signal<TablaClasificacion | null>(null);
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

  async cargar() {
    const c = this.comp();
    this.cargando.set(true);
    this.error.set('');
    this.tabla.set(null);
    try {
      const t = await this.api.clasificacion(c);
      if (c === this.comp()) this.tabla.set(t);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  diferencia(f: FilaClasificacion) {
    const d = f.favor - f.contra;
    return d > 0 ? `+${d}` : `${d}`;
  }
}
