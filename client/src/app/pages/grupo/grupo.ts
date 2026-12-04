import { Component, DestroyRef, OnInit, computed, inject, input, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiService, InfoGrupo, PartidoPorra, Ranking, Ronda } from '../../core/api.service';
import { Sesiones } from '../../core/sesiones';
import { mensajeError } from '../../core/interceptores';
import { Escudo } from '../../shared/escudo';
import { diaCorto, hace, hora } from '../../shared/formato';

type Estado = 'cargando' | 'no-existe' | 'unirse' | 'dentro' | 'error';
type Guardado = 'guardando' | 'guardado' | 'error';

/** Pantalla de un grupo: unirse, pronosticar la jornada y ver la clasificación. */
@Component({
  selector: 'app-grupo',
  imports: [FormsModule, RouterLink, Escudo],
  templateUrl: './grupo.html',
  styleUrl: './grupo.css',
})
export class Grupo implements OnInit {
  private api = inject(ApiService);
  private sesiones = inject(Sesiones);
  private router = inject(Router);
  private ruta = inject(ActivatedRoute);

  codigo = input.required<string>();
  cod = computed(() => this.codigo().toUpperCase());

  estado = signal<Estado>('cargando');
  error = signal('');
  info = signal<InfoGrupo | null>(null);
  pestana = signal<'jornada' | 'clasificacion'>('jornada');
  compartirAbierto = signal(false);
  copiado = signal('');

  // Unirse
  apodo = '';
  uniendo = signal(false);
  errorUnirse = signal('');

  // Jornada
  ronda = signal<Ronda | null>(null);
  cargandoRonda = signal(false);
  errorRonda = signal('');
  borradores = signal<Record<number, { local: string; visitante: string }>>({});
  guardado = signal<Record<number, Guardado>>({});
  abiertos = signal<Record<number, boolean>>({});
  private temporizadores = new Map<number, ReturnType<typeof setTimeout>>();

  // Clasificación
  ranking = signal<Ranking | null>(null);
  errorRanking = signal('');

  readonly hora = hora;
  readonly diaCorto = diaCorto;
  readonly hace = hace;

  indiceRonda = computed(() => {
    const r = this.ronda();
    return r ? r.rondas.findIndex((x) => x.clave === r.ronda) : -1;
  });
  nombreRonda = computed(() => {
    const r = this.ronda();
    return r?.rondas.find((x) => x.clave === r.ronda)?.nombre ?? '';
  });
  /** Partidos de la ronda agrupados por día. */
  dias = computed(() => {
    const grupos: { dia: string; partidos: PartidoPorra[] }[] = [];
    for (const p of this.ronda()?.partidos ?? []) {
      const dia = diaCorto(p.inicio);
      if (grupos.at(-1)?.dia !== dia) grupos.push({ dia, partidos: [] });
      grupos.at(-1)!.partidos.push(p);
    }
    return grupos;
  });
  pendientes = computed(() => (this.ronda()?.partidos ?? []).filter((p) => !p.bloqueado && !p.mio).length);

  enlace = computed(() => `${location.origin}/p/${this.cod()}`);
  textoInvitacion = computed(() => {
    const i = this.info();
    return `¡Únete a mi porra «${i?.grupo.nombre ?? ''}» de ${i?.grupo.competicion.nombre ?? 'fútbol'} en Redly! ${this.enlace()}`;
  });
  whatsapp = computed(() => `https://wa.me/?text=${encodeURIComponent(this.textoInvitacion())}`);
  enlacePersonal = computed(() => `${this.enlace()}#clave=${this.sesiones.token(this.cod()) ?? ''}`);

  constructor() {
    const intervalo = setInterval(() => {
      // Con partidos en juego, se refresca solo cada 2 minutos (si la pestaña está a la vista).
      if (document.visibilityState === 'visible' && this.ronda()?.partidos.some((p) => p.estado === 'jugando')) {
        this.cargarRonda(this.ronda()!.ronda, true);
      }
    }, 120_000);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(intervalo);
      this.temporizadores.forEach((t) => clearTimeout(t));
    });
  }

  ngOnInit() {
    this.iniciar();
  }

  private async iniciar() {
    // Enlace personal (#clave=…): recupera la porra en este navegador y borra la clave de la barra.
    const clave = location.hash.match(/clave=([a-f0-9]{64})/)?.[1];
    if (clave) {
      history.replaceState(null, '', location.pathname + location.search);
      this.sesiones.guardar({ codigo: this.cod(), token: clave, apodo: '', nombre: '', competicion: '' });
    }
    if (this.ruta.snapshot.queryParamMap.get('nueva')) {
      this.compartirAbierto.set(true);
      this.router.navigate([], { queryParams: {}, replaceUrl: true }); // que no vuelva a salir al recargar
    }
    try {
      const info = await this.api.grupo(this.cod());
      this.info.set(info);
      if (info.yo) {
        this.sesiones.actualizar(this.cod(), {
          apodo: info.yo.apodo, nombre: info.grupo.nombre, competicion: info.grupo.competicion.nombre,
        });
        this.estado.set('dentro');
        this.cargarRonda();
      } else {
        if (this.sesiones.token(this.cod())) this.sesiones.olvidar(this.cod()); // clave que ya no vale
        this.estado.set('unirse');
      }
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.estado.set('no-existe');
      } else {
        this.error.set(mensajeError(err));
        this.estado.set('error');
      }
    }
  }

  reintentar() {
    this.estado.set('cargando');
    this.iniciar();
  }

  async unirse() {
    if (this.uniendo()) return;
    this.errorUnirse.set('');
    this.uniendo.set(true);
    try {
      const r = await this.api.unirse(this.cod(), this.apodo);
      this.sesiones.guardar({
        codigo: r.grupo.codigo, token: r.token, apodo: r.miembro.apodo,
        nombre: r.grupo.nombre, competicion: r.grupo.competicion.nombre,
      });
      this.info.update((i) => (i ? { ...i, yo: r.miembro, personas: i.personas + 1 } : i));
      this.estado.set('dentro');
      this.cargarRonda();
    } catch (err) {
      this.errorUnirse.set(mensajeError(err));
    } finally {
      this.uniendo.set(false);
    }
  }

  async cargarRonda(clave?: string, silencioso = false) {
    if (!silencioso) {
      this.cargandoRonda.set(true);
      this.errorRonda.set('');
    }
    try {
      const r = await this.api.ronda(this.cod(), clave);
      this.ronda.set(r);
      // Los borradores de partidos ya guardados salen de lo que dice el servidor.
      const b: Record<number, { local: string; visitante: string }> = {};
      for (const p of r.partidos) {
        const actual = this.borradores()[p.id];
        b[p.id] = actual && this.guardado()[p.id] === 'guardando'
          ? actual
          : { local: p.mio ? String(p.mio.local) : '', visitante: p.mio ? String(p.mio.visitante) : '' };
      }
      this.borradores.set(b);
    } catch (err) {
      if (!silencioso) this.errorRonda.set(mensajeError(err));
    } finally {
      this.cargandoRonda.set(false);
    }
  }

  irARonda(delta: number) {
    const r = this.ronda();
    const i = this.indiceRonda() + delta;
    if (r && i >= 0 && i < r.rondas.length) this.cargarRonda(r.rondas[i].clave);
  }

  elegirRonda(clave: string) {
    this.cargarRonda(clave);
  }

  /** Cada cambio en un marcador: cuando están los dos goles, se guarda solo al poco de dejar de escribir. */
  cambiar(p: PartidoPorra, lado: 'local' | 'visitante', valor: string) {
    const limpio = valor.replace(/\D/g, '').slice(0, 2);
    const nuevo = { ...(this.borradores()[p.id] ?? { local: '', visitante: '' }), [lado]: limpio };
    this.borradores.update((b) => ({ ...b, [p.id]: nuevo }));
    clearTimeout(this.temporizadores.get(p.id));
    if (nuevo.local === '' || nuevo.visitante === '') return;
    this.temporizadores.set(p.id, setTimeout(() => this.guardar(p, nuevo), 600));
  }

  private async guardar(p: PartidoPorra, valor: { local: string; visitante: string }) {
    const local = Number(valor.local);
    const visitante = Number(valor.visitante);
    if (p.mio && p.mio.local === local && p.mio.visitante === visitante) return;
    this.guardado.update((g) => ({ ...g, [p.id]: 'guardando' }));
    try {
      await this.api.pronosticar(this.cod(), p.id, local, visitante);
      this.ronda.update((r) => r && {
        ...r,
        partidos: r.partidos.map((x) => (x.id === p.id
          ? { ...x, mio: { local, visitante, puntos: null }, pronosticados: x.pronosticados + (x.mio ? 0 : 1) }
          : x)),
      });
      this.guardado.update((g) => ({ ...g, [p.id]: 'guardado' }));
    } catch (err) {
      this.guardado.update((g) => ({ ...g, [p.id]: 'error' }));
      this.errorRonda.set(mensajeError(err));
      if (err instanceof HttpErrorResponse && err.status === 409) this.cargarRonda(this.ronda()?.ronda, true);
    }
  }

  alternar(id: number) {
    this.abiertos.update((a) => ({ ...a, [id]: !a[id] }));
  }

  async verPestana(p: 'jornada' | 'clasificacion') {
    this.pestana.set(p);
    if (p === 'clasificacion') {
      this.errorRanking.set('');
      try {
        this.ranking.set(await this.api.clasificacion(this.cod()));
      } catch (err) {
        this.errorRanking.set(mensajeError(err));
      }
    }
  }

  async compartir() {
    if (navigator.share) {
      try {
        await navigator.share({ title: this.info()?.grupo.nombre, text: this.textoInvitacion() });
        return;
      } catch {
        // cancelado o no disponible: se abre el panel
      }
    }
    this.compartirAbierto.set(true);
  }

  async copiar(texto: string, que: string) {
    try {
      await navigator.clipboard.writeText(texto);
      this.copiado.set(que);
      setTimeout(() => this.copiado.set(''), 2500);
    } catch {
      this.copiado.set('');
      prompt('Copia este enlace:', texto);
    }
  }

  olvidar() {
    if (!confirm('¿Quitar esta porra de este móvil? Si no has guardado tu enlace personal, no podrás volver a entrar con el mismo apodo.')) return;
    this.sesiones.olvidar(this.cod());
    this.router.navigate(['/']);
  }

  // ---------- Ayudas para la plantilla ----------

  marcador(p: PartidoPorra) {
    return p.goles.local != null && p.goles.visitante != null ? `${p.goles.local} - ${p.goles.visitante}` : '';
  }

  textoEstado(p: PartidoPorra) {
    switch (p.estado) {
      case 'jugando': return 'En juego';
      case 'terminado': return 'Final';
      case 'aplazado': return 'Aplazado';
      case 'cancelado': return 'Cancelado';
      default: return p.bloqueado ? 'Empezado' : hora(p.inicio);
    }
  }

  clasePuntos(pts: number | null | undefined) {
    return pts == null ? '' : pts >= 3 ? 'exacto' : pts > 0 ? 'signo' : 'fallo';
  }
}
