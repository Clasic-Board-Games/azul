import { CROWN, GLAZES } from '@tessera/rules';

/** One symbol per glaze (and the crown), so colour-blind players can tell them apart. */
export const SYM: Record<number, { d: string; f: string }> = {
  0: { d: 'M10 3.5L16.5 10L10 16.5L3.5 10Z', f: 'rgba(255,255,255,.92)' },
  1: { d: 'M10 4.5a5.5 5.5 0 1 0 .01 0Z', f: '#fff7dc' },
  2: { d: 'M10 3.5L16.8 15.5H3.2Z', f: '#ffe6da' },
  3: { d: 'M10 3a7 7 0 1 0 .01 0Z M10 6.6a3.4 3.4 0 1 1-.01 0Z', f: '#e8a91c' },
  4: { d: 'M10 2.5L12.2 7.8L17.5 10L12.2 12.2L10 17.5L7.8 12.2L2.5 10L7.8 7.8Z', f: '#1a9a8f' },
  [CROWN]: { d: 'M3 15L4 6L8 10L10 4L12 10L16 6L17 15Z', f: '#14161b' },
};
export const glazeName = (c: number) => (c === CROWN ? 'Crown' : GLAZES[c]);
const cls = (c: number) => (c === CROWN ? 'gc' : `g${c}`);
const svg = (c: number) => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${SYM[c].d}" fill="${SYM[c].f}" fill-rule="evenodd"/></svg>`;

/** A tile as a span. `extra` adds classes, `style` inline style (animation delays). */
export function tile(c: number, extra = '', style = '') {
  return `<span class="tile ${cls(c)} ${extra}"${style ? ` style="${style}"` : ''}>${svg(c)}</span>`;
}
/** A tile you can press. */
export function tileBtn(c: number, data: string, label: string, extra = '', style = '') {
  return `<button class="tile ${cls(c)} ${extra}" ${data} aria-label="${label}"${style ? ` style="${style}"` : ''}>${svg(c)}</button>`;
}
export const slot = (extra = '') => `<span class="tile slot ${extra}"></span>`;
export const ghost = (c: number) => `<span class="tile ${cls(c)} ghost">${svg(c)}</span>`;
