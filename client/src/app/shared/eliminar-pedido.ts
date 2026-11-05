import { ApiService } from '../core/api.service';
import { mensajeError } from '../core/interceptores';
import { Pedido } from '../core/modelos';

/**
 * Pregunta antes de eliminar un pedido y lo elimina si se confirma.
 * Devuelve true si se ha eliminado. El borrado es recuperable desde la base de datos.
 */
export async function confirmarYEliminar(api: ApiService, p: Pedido): Promise<boolean> {
  const enHoja = p.entregaId ? '\n\nYa está en una hoja de entrega: esa hoja lo seguirá mostrando.' : '';
  const ok = confirm(
    `¿Eliminar el pedido ${p.codigo} de ${p.destinatario.nombre}?\n\nDejará de verse en la lista, en las búsquedas y al exportar.${enHoja}`,
  );
  if (!ok) return false;
  try {
    await api.eliminarPedido(p._id);
    return true;
  } catch (e) {
    alert(mensajeError(e));
    return false;
  }
}
