import { Component, OnDestroy, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { ApiService, Paquete } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { CabeceraPublica } from '../../shared/cabecera-publica';
import { PieLegal } from '../../shared/pie-legal';

// "2023-05-12 11:33:44" -> "12/05/2023 · 11:33" (hora local de la agencia, tal cual la da)
function fechaEvento(s: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1]} · ${m[4]}:${m[5]}` : (s ?? '');
}

/**
 * Buscador público de paquetes de cualquier agencia (SEUR, Correos, GLS, DHL, UPS…),
 * a partir del número de seguimiento. /buscar?n=NÚMERO busca directamente.
 */
@Component({
  selector: 'app-buscar',
  imports: [FormsModule, CabeceraPublica, PieLegal],
  templateUrl: './buscar.html',
  styleUrl: './buscar.css',
})
export class Buscar implements OnDestroy {
  private api = inject(ApiService);
  private ruta = inject(ActivatedRoute);
  private router = inject(Router);

  numero = '';
  resultado = signal<Paquete | null>(null);
  buscando = signal(false);
  segundos = signal(0);
  error = signal('');
  private reloj: ReturnType<typeof setInterval> | null = null;
  fechaEvento = fechaEvento;

  tituloEstado = computed(() => ({
    entregado: 'Entregado',
    en_transito: 'En camino',
    sin_datos: 'Sin movimientos todavía',
  })[this.resultado()?.estado ?? 'sin_datos']);

  constructor() {
    const n = this.ruta.snapshot.queryParamMap.get('n');
    if (n) {
      this.numero = n;
      this.buscar();
    }
  }

  async buscar() {
    const numero = this.numero.replace(/\s+/g, '').toUpperCase();
    if (!numero || this.buscando()) return;
    this.numero = numero;
    this.router.navigate([], { queryParams: { n: numero }, replaceUrl: true });
    this.resultado.set(null);
    this.error.set('');
    this.buscando.set(true);
    this.segundos.set(0);
    this.reloj = setInterval(() => this.segundos.update((s) => s + 1), 1000);
    try {
      this.resultado.set(await this.api.buscarPaquete(numero));
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.buscando.set(false);
      this.pararReloj();
    }
  }

  private pararReloj() {
    if (this.reloj) clearInterval(this.reloj);
    this.reloj = null;
  }

  ngOnDestroy() {
    this.pararReloj();
  }
}
