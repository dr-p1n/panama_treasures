// Menu icons as inline SVG built with createElementNS (the CSP allows no inline style and no third-party files). One stroke, currentColor.
const PATHS = {
  summary: ['M4 4h7v7H4z', 'M13 4h7v4h-7z', 'M13 11h7v9h-7z', 'M4 14h7v6H4z'],
  inventory: ['M12 6a6 6 0 1 0 0 12a6 6 0 0 0 0-12z', 'M12 9v3l2 1.5', 'M9 2h6l-1 3.2h-4z', 'M9 22h6l-1-3.2h-4z'],
  clients: ['M12 4a4 4 0 1 0 0 8a4 4 0 0 0 0-8z', 'M4 21c0-4 4-6 8-6s8 2 8 6'],
  campaigns: ['M12 3l2.7 5.6l6.1.9l-4.4 4.3l1 6.1L12 17l-5.4 2.9l1-6.1L3.2 9.5l6.1-.9z'],
  content: ['M4 20l1-4L16 5l3 3L8 19z', 'M14 7l3 3'],
  loyalty: ['M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z', 'M12 8v8', 'M9.5 10c0-1 1-1.6 2.5-1.6s2.5.6 2.5 1.6s-1 1.5-2.5 1.9s-2.5.9-2.5 1.9s1 1.6 2.5 1.6s2.5-.6 2.5-1.6'],
  game: ['M4 9a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v6a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3z', 'M8 10v4', 'M6 12h4', 'M15.5 11h.01', 'M17.5 13h.01'],
  menu: ['M4 7h16', 'M4 12h16', 'M4 17h16'],
  other: ['M12 4a8 8 0 1 0 0 16a8 8 0 0 0 0-16z'],
};
const NS = 'http://www.w3.org/2000/svg';

export function icon(name) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'nav-ico');
  svg.setAttribute('aria-hidden', 'true');
  for (const d of PATHS[name] || PATHS.other) {
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', d);
    svg.append(p);
  }
  return svg;
}
