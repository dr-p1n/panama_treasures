// What the screen says about the e-mail of a new invitation, and the guard against creating it twice. No DOM here: tested with node --test.
export const EMAIL_RESULT = {
  sent: 'Se envió también por e-mail.',
  failed: 'No se pudo enviar el e-mail. Copie el enlace y envíelo por WhatsApp.',
  skipped: 'El envío de e-mails todavía no está configurado: envíe el enlace por WhatsApp.',
  not_allowed: 'Este cliente no tiene e-mail con consentimiento vigente: no se envió nada por e-mail.',
  not_requested: 'No se pidió enviarlo por e-mail.',
};

/** Runs `task` unless one with the same `key` is still running; the button stays disabled meanwhile. */
export async function once(busy, key, button, task) {
  if (busy.has(key)) return;
  busy.add(key);
  button.disabled = true;
  try { await task(); } finally { busy.delete(key); button.disabled = false; }
}
