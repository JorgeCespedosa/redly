import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { CabeceraPublica, EMAIL_VENTAS, MAILTO_VENTAS } from '../../shared/cabecera-publica';
import { CodigoBarras } from '../../shared/codigo-barras';
import { PieLegal } from '../../shared/pie-legal';

/** Página pública de Redly: qué es, para quién y cómo funciona. */
@Component({
  selector: 'app-landing',
  imports: [FormsModule, RouterLink, CabeceraPublica, CodigoBarras, PieLegal],
  templateUrl: './landing.html',
  styleUrl: './landing.css',
})
export class Landing {
  private router = inject(Router);
  numeroPaquete = '';

  buscarPaquete() {
    const n = this.numeroPaquete.replace(/\s+/g, '');
    if (n) this.router.navigate(['/buscar'], { queryParams: { n } });
  }

  mailtoVentas = MAILTO_VENTAS;
  emailVentas = EMAIL_VENTAS;
  anio = new Date().getFullYear();

  funciones = [
    {
      titulo: 'Alta del pedido en un minuto',
      texto: 'Desde el móvil, mientras hablas con el cliente. Los clientes habituales se rellenan solos y la provincia sale del código postal.',
    },
    {
      titulo: 'Etiquetas para impresora térmica',
      texto: 'Una etiqueta de 100×150 mm por caja, con el destinatario bien grande, el peso y su código de barras. El contenido nunca aparece.',
    },
    {
      titulo: 'Hoja de entrega para firmar',
      texto: 'Lista de cajas, pesos y totales del día, con hueco para la firma del transportista y la hora de recogida.',
    },
    {
      titulo: 'Comprobación de la carga',
      texto: 'Escanea cada caja al subirla al camión. Si falta una o se cuela otra que no toca, la app pita y te lo dice.',
    },
    {
      titulo: 'Pruebas para reclamar',
      texto: 'Si algo no llega, tienes en una ficha las cajas, los pesos, la hora de entrega, qué se escaneó y quién hizo cada cosa.',
    },
    {
      titulo: 'Seguimiento para tus clientes',
      texto: 'Quien recibe la caja escanea su código y ve si está enviada o entregada, sin que nadie más vea sus datos.',
    },
  ];

  pasos = [
    { n: '1', titulo: 'Apunta el pedido', texto: 'Por teléfono o WhatsApp, lo escribes una sola vez en el móvil o en el PC.' },
    { n: '2', titulo: 'Imprime y prepara', texto: 'Salen las etiquetas de todas las cajas. Marcas el pedido como preparado.' },
    { n: '3', titulo: 'Entrega y comprueba', texto: 'Generas la hoja, escaneas las cajas al cargarlas y el transportista firma.' },
  ];
}
