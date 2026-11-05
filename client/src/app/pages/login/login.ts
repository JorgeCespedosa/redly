import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { mensajeError } from '../../core/interceptores';

@Component({
  selector: 'app-login',
  imports: [FormsModule],
  template: `
    <div class="caja tarjeta">
      <img class="logo" src="logo.svg" alt="Redly" width="138" height="48" />
      <p class="lema">Pedidos, etiquetas y entregas</p>
      <form (ngSubmit)="entrar()">
        <label for="usuario">Usuario</label>
        <input id="usuario" name="usuario" [(ngModel)]="usuario" autocomplete="username" autocapitalize="none" required />
        <label for="password">Contraseña</label>
        <input id="password" name="password" type="password" [(ngModel)]="password" autocomplete="current-password" required />
        @if (error()) { <div class="error">{{ error() }}</div> }
        <div class="acciones">
          <button class="principal ancho" type="submit" [disabled]="enviando()">{{ enviando() ? 'Entrando…' : 'Entrar' }}</button>
        </div>
      </form>
    </div>
  `,
  styles: `
    .caja { max-width: 420px; margin: 8vh auto 0; padding: 28px 24px; }
    .logo { display: block; height: 44px; width: auto; }
    .lema { color: var(--suave); margin: 6px 0 8px; }
  `,
})
export class Login {
  private auth = inject(AuthService);
  private router = inject(Router);
  usuario = '';
  password = '';
  error = signal('');
  enviando = signal(false);

  async entrar() {
    if (!this.usuario || !this.password) return this.error.set('Escribe usuario y contraseña');
    this.enviando.set(true);
    this.error.set('');
    try {
      await this.auth.entrar(this.usuario, this.password);
      this.router.navigate(['/pedidos']);
    } catch (e) {
      this.error.set(mensajeError(e));
    } finally {
      this.enviando.set(false);
    }
  }
}
