import { Directive, ElementRef, effect, inject, input } from '@angular/core';
import JsBarcode from 'jsbarcode';

/** Dibuja un código de barras CODE128 dentro de un <svg>. */
@Directive({ selector: 'svg[codigoBarras]' })
export class CodigoBarras {
  codigoBarras = input.required<string>();
  private el = inject(ElementRef<SVGElement>);

  constructor() {
    effect(() => {
      JsBarcode(this.el.nativeElement, this.codigoBarras(), {
        format: 'CODE128',
        width: 2.4,
        height: 70,
        displayValue: true,
        fontSize: 22,
        font: 'Arial',
        margin: 0,
      });
    });
  }
}
