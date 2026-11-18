// "Hay cambios sin guardar": one flag for the whole screen. A form marks it on the first keystroke and clears it
// when a save works or a new screen is drawn. Leaving (another tab, a back link, closing the page) asks first.
let dirty = false;

export const setDirty = (value) => { dirty = Boolean(value); };
export const isDirty = () => dirty;

/** True when it is fine to leave: nothing unsaved, or the person said so. Clears the flag when they do. */
export function confirmLeave() {
  if (!dirty) return true;
  if (!globalThis.confirm('Hay cambios sin guardar. ¿Salir sin guardarlos?')) return false;
  dirty = false;
  return true;
}

/** Mark the screen unsaved as soon as anything in `form` is edited. */
export function trackForm(form) {
  form.addEventListener('input', () => { dirty = true; });
  form.addEventListener('change', () => { dirty = true; });
}

if (typeof addEventListener === 'function') {
  addEventListener('beforeunload', (ev) => {
    if (!dirty) return;
    ev.preventDefault();
    ev.returnValue = '';
  });
}
