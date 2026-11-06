import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth.service';
import { mensajeError } from '../../core/interceptores';
import { CabeceraPublica } from '../../shared/cabecera-publica';
import { PieLegal } from '../../shared/pie-legal';

@Component({
  selector: 'app-login',
  imports: [FormsModule, CabeceraPublica, PieLegal],
  template: `
    <app-cabecera-publica />
    <div class="caja tarjeta">
      <h1>Iniciar sesión</h1>
      <p class="lema">Entra con el usuario que te ha dado tu empresa.</p>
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
    <footer class="pie-legal"><app-pie-legal /></footer>
  `,
  styles: `
    .pie-legal { display: flex; justify-content: center; padding: 32px 16px; }
    .caja { max-width: 420px; margin: 8vh auto 0; padding: 28px 24px; }
    @media (max-width: 460px) { .caja { margin: 24px 16px 0; } }
    h1 { margin: 0; }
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
