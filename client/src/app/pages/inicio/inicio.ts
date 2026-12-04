import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { ApiService, Competicion } from '../../core/api.service';
import { Sesiones } from '../../core/sesiones';
import { mensajeError } from '../../core/interceptores';

/** Portada: mis porras, crear una nueva o entrar con un código. */
@Component({
  selector: 'app-inicio',
  imports: [FormsModule, RouterLink],
  templateUrl: './inicio.html',
  styleUrl: './inicio.css',
})
export class Inicio {
  private api = inject(ApiService);
  private router = inject(Router);
  sesiones = inject(Sesiones);

  competiciones = signal<Competicion[]>([
    { codigo: 'PD', nombre: 'LaLiga' },
    { codigo: 'CL', nombre: 'Champions League' },
  ]);
  nombre = '';
  competicion = 'PD';
  apodo = '';
  codigo = '';
  creando = signal(false);
  error = signal('');
  errorCodigo = signal('');

  constructor() {
    this.api.competiciones().then((c) => c.length && this.competiciones.set(c)).catch(() => {});
  }

  async crear() {
    if (this.creando()) return;
    this.error.set('');
    this.creando.set(true);
    try {
      const r = await this.api.crearGrupo({ nombre: this.nombre, competicion: this.competicion, apodo: this.apodo });
      this.sesiones.guardar({
        codigo: r.grupo.codigo, token: r.token, apodo: r.miembro.apodo,
        nombre: r.grupo.nombre, competicion: r.grupo.competicion.nombre,
      });
      await this.router.navigate(['/p', r.grupo.codigo], { queryParams: { nueva: 1 } });
    } catch (err) {
      this.error.set(mensajeError(err));
    } finally {
      this.creando.set(false);
    }
  }

  entrar() {
    // Vale el código («AB3K9Q») o el enlace entero («https://www.redly.es/p/AB3K9Q»).
    const c = (this.codigo.trim().toUpperCase().match(/([A-Z0-9]{6})\/?$/) ?? [])[1];
    if (!c) {
      this.errorCodigo.set('El código tiene 6 letras y números, por ejemplo AB3K9Q.');
      return;
    }
    this.errorCodigo.set('');
    this.router.navigate(['/p', c]);
  }
}
