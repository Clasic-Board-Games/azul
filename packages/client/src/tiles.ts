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

/**
 * Tile sets from the launcher Locker (cosmetics.ts). The viewer sees every tile in their own set. Each set keeps
 * five clearly different glazes (and the symbols), so the colours still mean the same thing.
 */
const TILE_SETS: Record<string, { round: boolean; g: [string, string, string][] }> = {
  seaglass: { round: true, g: [['#bae6fd', '#38bdf8', '#0369a1'], ['#fef3c7', '#fcd34d', '#b45309'], ['#fecaca', '#f87171', '#b91c1c'], ['#94a3b8', '#475569', '#1e293b'], ['#ffffff', '#e0f2f1', '#99c2bd']] },
  terracotta: { round: false, g: [['#7aa6c2', '#3b6e8f', '#20435a'], ['#f3c98b', '#e0a458', '#9a6324'], ['#f0915f', '#c2410c', '#7c2d12'], ['#6b4b36', '#3f2a1d', '#1c120b'], ['#fbf1e4', '#f0dcc3', '#c9ad8a']] },
  gem: { round: true, g: [['#93c5fd', '#2563eb', '#1e3a8a'], ['#fde68a', '#ca8a04', '#713f12'], ['#fda4af', '#dc2626', '#7f1d1d'], ['#6d28d9', '#3b0764', '#1e0536'], ['#ecfdf5', '#a7f3d0', '#34d399']] },
};
export function applyTileSet(key: string | null) {
  let st = document.getElementById('tsLook') as HTMLStyleElement | null;
  const set = key ? TILE_SETS[key] : undefined;
  if (!set) { st?.remove(); return; }
  if (!st) { st = document.createElement('style'); st.id = 'tsLook'; document.head.appendChild(st); }
  st.textContent = set.g.map(([a, b, c], i) => `.tile.g${i} { --g: linear-gradient(145deg,${a},${b} 55%,${c}); --side: ${c}; }`).join('\n')
    + (set.round ? '\n.tile:not(.slot) { border-radius: 50%; }' : '');
}
