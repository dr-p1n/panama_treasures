// The sheet of labels for a normal printer. It is drawn into #print-sheet, which only the printer sees (admin.css, @media print),
// and the browser's own print window chooses the printer. Each label: a QR that opens the piece, the panel number, the shop code, the name.
import { el } from './dom.js';
import { pieceUrl } from './labels-format.js';
import { qrPath } from './qr.js';

const SVG = 'http://www.w3.org/2000/svg';

function qrSvg(text) {
  const { d, side } = qrPath(text);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', `0 0 ${side} ${side}`);
  svg.setAttribute('class', 'label-qr');
  svg.setAttribute('shape-rendering', 'crispEdges');
  const path = document.createElementNS(SVG, 'path');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(path);
  return svg;
}

export const labelNode = (row, origin) => el('div', { class: 'label' },
  qrSvg(pieceUrl(origin, row.id)),
  el('div', { class: 'label-text' },
    el('p', { class: 'label-no' }, row.no),
    row.code ? el('p', { class: 'label-code' }, `Cód. ${row.code}`) : null,
    el('p', { class: 'label-title' }, row.title)));

/** Draw the sheet for `rows` (labelOf results) and open the print window. */
export function printLabels(rows) {
  if (!rows.length) return;
  let sheet = document.getElementById('print-sheet');
  if (!sheet) { sheet = el('div', { id: 'print-sheet' }); document.body.append(sheet); }
  sheet.replaceChildren(...rows.map((r) => labelNode(r, location.origin)));
  document.body.classList.add('printing-labels');
  addEventListener('afterprint', () => document.body.classList.remove('printing-labels'), { once: true });
  window.print();
}
