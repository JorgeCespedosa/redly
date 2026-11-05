import { Component, DestroyRef, OnInit, inject, input, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormArray, FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { catchError, debounceTime, distinctUntilChanged, of, switchMap } from 'rxjs';
import { ApiService, DatosPedido } from '../../core/api.service';
import { mensajeError } from '../../core/interceptores';
import { AGENCIAS, Agencia, Cliente, Pedido, textoEstado } from '../../core/modelos';
import { kg, leerPeso, provinciaDeCp } from '../../shared/formato';

const PESO = /^\d{1,3}([.,]\d{1,2})?$/;

@Component({
  selector: 'app-pedido-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './pedido-form.html',
  styleUrl: './pedido-form.css',
})
export class PedidoForm implements OnInit {
  /** Viene de la ruta /pedidos/:id/editar */
  id = input<string>();

  private fb = inject(FormBuilder);
  private api = inject(ApiService);
  private router = inject(Router);
  private destroyRef = inject(DestroyRef);

  agencias = AGENCIAS;
  kg = kg;
  textoEstado = textoEstado;

  form = this.fb.nonNullable.group({
    destinatario: this.fb.nonNullable.group({
      nombre: ['', [Validators.required, Validators.maxLength(200)]],
      telefono: ['', [Validators.required, Validators.pattern(/^[\d\s+().-]{9,20}$/)]],
      email: ['', [Validators.email]],
      direccion: ['', Validators.required],
      cp: ['', [Validators.required, Validators.pattern(/^(0[1-9]|[1-4]\d|5[0-2])\d{3}$/)]],
      localidad: ['', Validators.required],
      provincia: ['', Validators.required],
    }),
    agencia: ['' as Agencia | '', Validators.required],
    numCajas: [1, [Validators.required, Validators.min(1), Validators.max(50)]],
    pesos: this.fb.nonNullable.array([this.controlPeso()]),
    contenido: [''],
    observaciones: [''],
  });

  clienteId = signal<string | null>(null);
  sugerencias = signal<Cliente[]>([]);
  pedidoEditado = signal<Pedido | null>(null);
  bloqueado = signal(false); // ya entregado: solo se pueden cambiar las observaciones
  cargando = signal(false);
  guardando = signal(false);
  error = signal('');
  guardado = signal<Pedido | null>(null);

  get pesos() {
    return this.form.controls.pesos as FormArray;
  }
  get d() {
    return this.form.controls.destinatario.controls;
  }

  ngOnInit() {
    // Autocompletar clientes habituales al escribir el nombre.
    this.d.nombre.valueChanges.pipe(
      debounceTime(250),
      distinctUntilChanged(),
      switchMap((q) => (q.trim().length >= 2 && !this.bloqueado() ? this.api.buscarClientes(q) : of([]))),
      catchError(() => of([])),
      takeUntilDestroyed(this.destroyRef),
    ).subscribe((lista) => this.sugerencias.set(lista));

    // Provincia automática a partir del código postal.
    this.d.cp.valueChanges.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((cp) => {
      const provincia = provinciaDeCp(cp);
      if (provincia && !this.d.provincia.value) this.d.provincia.setValue(provincia);
    });

    const id = this.id();
    if (id) this.cargar(id);
  }

  private controlPeso(valor = '') {
    return this.fb.nonNullable.control(valor, [Validators.required, Validators.pattern(PESO), (c) =>
      leerPeso(c.value) > 0 ? null : { peso: true }]);
  }

  private async cargar(id: string) {
    this.cargando.set(true);
    try {
      const p = await this.api.pedido(id);
      this.pedidoEditado.set(p);
      this.clienteId.set(p.clienteId ?? null);
      this.form.patchValue({
        destinatario: { ...p.destinatario, email: p.destinatario.email ?? '' },
        agencia: p.agencia,
        numCajas: p.cajas.length,
        contenido: p.contenido,
        observaciones: p.observaciones,
      });
      this.ajustarCajas(p.cajas.map((c) => kg(c.pesoKg)));
      this.sugerencias.set([]);
      if (!['pendiente', 'preparado'].includes(p.estado)) {
        this.bloqueado.set(true);
        this.form.disable();
        this.form.controls.observaciones.enable();
      }
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.cargando.set(false);
    }
  }

  elegirCliente(c: Cliente) {
    this.clienteId.set(c._id);
    this.form.controls.destinatario.setValue({
      nombre: c.nombre, telefono: c.telefono, email: c.email ?? '', direccion: c.direccion,
      cp: c.cp, localidad: c.localidad, provincia: c.provincia,
    }, { emitEvent: false });
    this.sugerencias.set([]);
  }

  cerrarSugerencias() {
    setTimeout(() => this.sugerencias.set([]), 200);
  }

  elegirAgencia(a: Agencia) {
    if (!this.bloqueado()) this.form.controls.agencia.setValue(a);
  }

  cambiarCajas(delta: number) {
    const n = Math.min(50, Math.max(1, (Number(this.form.controls.numCajas.value) || 1) + delta));
    this.form.controls.numCajas.setValue(n);
    this.ajustarCajas();
  }

  // Añade o quita casillas de peso para que haya una por caja.
  ajustarCajas(valores?: string[]) {
    const n = valores?.length ?? Math.min(50, Math.max(1, Number(this.form.controls.numCajas.value) || 1));
    while (this.pesos.length < n) this.pesos.push(this.controlPeso());
    while (this.pesos.length > n) this.pesos.removeAt(this.pesos.length - 1);
    if (valores) valores.forEach((v, i) => this.pesos.at(i).setValue(v));
  }

  copiarPrimerPeso() {
    const primero = this.pesos.at(0).value;
    this.pesos.controls.forEach((c) => c.setValue(primero));
  }

  totalKg() {
    return this.pesos.controls.reduce((s, c) => s + (leerPeso(c.value) || 0), 0);
  }

  async guardar() {
    this.error.set('');
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      this.error.set('Revisa los campos marcados en rojo');
      return;
    }
    const v = this.form.getRawValue();
    const datos: DatosPedido = {
      clienteId: this.clienteId(),
      destinatario: v.destinatario,
      agencia: v.agencia as Agencia,
      pesos: v.pesos,
      contenido: v.contenido,
      observaciones: v.observaciones,
    };
    this.guardando.set(true);
    try {
      const id = this.id();
      if (id) {
        await this.api.editarPedido(id, datos);
        this.router.navigate(['/pedidos']);
      } else {
        this.guardado.set(await this.api.crearPedido(datos));
        window.scrollTo(0, 0);
      }
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.guardando.set(false);
    }
  }

  otroPedido() {
    this.guardado.set(null);
    this.clienteId.set(null);
    this.form.reset();
    this.ajustarCajas();
    window.scrollTo(0, 0);
  }
}
