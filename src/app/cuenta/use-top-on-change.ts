import { useEffect, useRef } from 'react';

/**
 * Each step of a flow starts at its beginning: on a phone the page stayed where the last button was, so the next screen looked cut off.
 * When `step` changes (never on the first render) it scrolls to the element the returned ref is on, or to the top of the page.
 */
export function useTopOnChange<T extends HTMLElement = HTMLElement>(step: unknown) {
  const ref = useRef<T>(null);
  const last = useRef(step);
  useEffect(() => {
    if (last.current === step) return;
    last.current = step;
    if (ref.current) ref.current.scrollIntoView({ block: 'start', behavior: 'instant' });
    else window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);
  return ref;
}
