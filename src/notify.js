/**
 * Aviso por correo al administrador cuando alguien se suscribe.
 *
 * Se activa poniendo NOTIFY_EMAIL (a quién avisar). Si falla, solo se
 * registra en el log: el alta del suscriptor no se ve afectada.
 */

const db = require("./db");

function esc(text) {
  return String(text ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}

async function notifyNewSubscriber(email, { resubscribed = false } = {}) {
  const { NOTIFY_EMAIL, RESEND_API_KEY, NEWSLETTER_FROM } = process.env;
  if (!NOTIFY_EMAIL || !RESEND_API_KEY) return;

  const total = await db.countActive();
  const what = resubscribed ? "ha vuelto a suscribirse" : "se ha suscrito";

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${RESEND_API_KEY.trim()}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from: NEWSLETTER_FROM || "Redly <onboarding@resend.dev>",
        to: NOTIFY_EMAIL.trim(),
        subject: `Nuevo suscriptor en Redly (${total} en total)`,
        html: `<div style="font:15px/1.6 Arial,Helvetica,sans-serif;color:#141414">
  <p><b>${esc(email)}</b> ${what} a Redly.</p>
  <p>Suscriptores activos: <b>${total}</b></p>
</div>`,
      }),
    });
    if (!response.ok) console.error(`No se pudo enviar el aviso de nuevo suscriptor (${response.status}): ${await response.text()}`);
  } catch (err) {
    console.error("No se pudo enviar el aviso de nuevo suscriptor:", err.message);
  }
}

module.exports = { notifyNewSubscriber };
