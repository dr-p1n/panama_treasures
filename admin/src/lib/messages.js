// What a shop owner sees when the panel refuses a request: Spanish first.
// The English `code` travels along for whoever has to diagnose a setup problem.
export const MESSAGES = {
  access_not_configured: 'El panel todavía no está configurado. Avise a quien lo administra.',
  access_misconfigured: 'El panel está mal configurado. Avise a quien lo administra.',
  access_unavailable: 'No pudimos verificar su sesión en este momento. Intente de nuevo en un minuto.',
  access_required: 'Inicie sesión para continuar.',
  access_denied: 'No pudimos verificar su sesión. Cierre la pestaña e ingrese de nuevo.',
  not_registered: 'Su correo no tiene acceso a este panel. Pida a un propietario que lo agregue.',
  forbidden_role: 'Su rol no permite esta acción.',
  csrf: 'Solicitud rechazada. Recargue la página e intente de nuevo.',
  wrong_host: 'No encontrado.',
  not_found: 'No encontrado.',
  method_not_allowed: 'Acción no permitida.',
  db_not_configured: 'La base de datos todavía no está conectada. Avise a quien lo administra.',
  db_error: 'No pudimos leer la base de datos. Avise a quien lo administra.',
  invalid: 'Revise los campos marcados.',
  forbidden_field: 'Su rol no permite cambiar ese campo.',
  conflict: 'Otra persona modificó este elemento. Se cargó la versión más reciente; revise y vuelva a intentar.',
  invalid_transition: 'Ese cambio de estado no es posible desde el estado actual.',
  slot_full: 'Ese horario ya tiene 2 citas confirmadas. Rechace o cancele esta cita y propóngale otro horario por WhatsApp.',
  slot_past: 'Ese horario ya pasó; no se puede confirmar.',
  bad_json: 'No se pudo leer la solicitud.',
  body_too_large: 'La solicitud es demasiado grande.',
  publish_not_configured: 'Publicar todavía no está configurado. Avise a quien lo administra.',
  publish_throttled: 'Ya se pidió publicar hace un momento. Espere un minuto.',
  github_rejected: 'No se pudo iniciar la publicación. Avise a quien lo administra.',
  github_unreachable: 'No se pudo contactar el servicio de publicación. Intente de nuevo en un minuto.',
  photos_not_configured: 'El almacén de imágenes todavía no está conectado. Avise a quien lo administra.',
  empty_image: 'No se recibió ninguna imagen.',
  image_too_large: 'La imagen pesa más de 6 MB. Reduzca su tamaño e intente de nuevo.',
  unsupported_image: 'Solo se aceptan imágenes JPG, PNG, WebP o AVIF.',
  storage_error: 'No se pudo guardar la imagen. Intente de nuevo en un minuto.',
  internal_error: 'Algo salió mal. Intente de nuevo; si sigue igual, avise a quien lo administra.',
  admin_host_not_configured: 'El panel todavía no está configurado. Avise a quien lo administra.',
};

/** `access_denied:aud` and friends share one message; the full code stays in the diagnostic. */
export const messageFor = (code) => MESSAGES[String(code).split(':')[0]] || 'No se pudo completar la solicitud.';
