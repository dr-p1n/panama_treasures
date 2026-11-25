'use client';
import { useEffect } from 'react';

// Mounts one interactive island (public/consulta/<name>.js, built by scripts/build-consulta-island.mjs) into an empty container.
// The script is added on every mount and removed on unmount, so going Quilate to Buril and back draws the island again
// (next/script would run a given src only once). React never renders children into the container: the island owns it.
export default function ConsultaIsland({ name }: { name: 'quilate' | 'buril' }) {
  useEffect(() => {
    const host = document.getElementById('consulta-app');
    const script = document.createElement('script');
    script.src = `/consulta/${name}.js`;
    script.async = true;
    document.body.appendChild(script);
    return () => {
      script.remove();
      host?.replaceChildren();
    };
  }, [name]);

  return (
    <>
      <div id="consulta-app" className="pt-consulta" aria-live="polite" />
      <noscript>
        <p className="text-offwhite/60 text-sm">Esta consulta necesita JavaScript. Si prefieres, escríbenos por WhatsApp y te respondemos.</p>
      </noscript>
    </>
  );
}
