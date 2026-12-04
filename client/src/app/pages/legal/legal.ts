import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ACTUALIZADO, TITULAR } from './titular';

/** Aviso legal, política de privacidad y política de cookies (la ruta indica cuál con data.tipo). */
@Component({
  selector: 'app-legal',
  imports: [RouterLink],
  templateUrl: './legal.html',
  styleUrl: './legal.css',
})
export class Legal {
  tipo = input.required<'aviso-legal' | 'privacidad' | 'cookies'>();
  t = TITULAR;
  actualizado = ACTUALIZADO;
}
