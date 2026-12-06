import { BOT_BLURB, MAX_PLAYERS, MIN_PLAYERS, MODE_LABEL, ladderFor, rulesSummary, sanitizeTable, type BotLevel, type TableSettings, type WallMode } from '@tessera/rules';
import { joinRoom } from './lobby.js';
import { net } from './net.js';
import { app, setSetting } from './state.js';
import { $, esc, toast } from './ui.js';

let S: TableSettings = sanitizeTable({ wall: 'classic', helper: false, name: '', players: 3 });
let wantRanked = true;
const WALL_BLURB: Record<WallMode, string> = {
  classic: 'Each glaze has its printed spot in every row. Ranked games use this.',
  free: 'Set a tile in any column of its row, never the same glaze twice in a column. Casual only.',
};
const WALL_ART: Record<WallMode, string> = { classic: '#1f4fbf', free: '#d9482b' };

function set(patch: Partial<TableSettings>) { S = sanitizeTable({ ...S, ...patch }); render(); }

function render() {
  $('#modeCards').innerHTML = (['classic', 'free'] as WallMode[]).map(k => `<button type="button" class="mode${k === S.wall ? ' on' : ''}" data-wall="${k}" role="radio" aria-checked="${k === S.wall}" style="--mc:${WALL_ART[k]}"><b>${MODE_LABEL[k]}</b><small>${esc(WALL_BLURB[k])}</small><span class="meta">30–45 min · ages 8+ · 2 to 4 players</span></button>`).join('');
  const f: string[] = [];
  f.push(`<label class="field"><span>Seats</span><select data-k="players">${Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => i + MIN_PLAYERS).map(n => `<option ${n === S.players ? 'selected' : ''}>${n}</option>`).join('')}</select></label>`);
  f.push(`<label class="field"><span>Bots fill empty seats at</span><select id="setDiff">${([0, 1, 2, 3] as BotLevel[]).map(l => `<option value="${l}" ${l === 1 ? 'selected' : ''}>${BOT_BLURB[l]}</option>`).join('')}<option value="mix">Mixed table</option></select></label>`);
  f.push(`<label class="chk"><input type="checkbox" data-k="helper" ${S.helper ? 'checked' : ''}> Kids helper: glowing racks and a warning before tiles break (casual)</label>`);
  f.push(`<label class="field"><span>Table name</span><input data-k="name" maxlength="40" value="${esc(S.name)}" placeholder="Tessera table"></label>`);
  f.push(`<label class="chk"><input type="checkbox" id="setRanked" ${wantRanked ? 'checked' : ''}> Ranked (classic mosaic, no helper)</label>`);
  $('#form').innerHTML = f.join('');
  const lad = ladderFor(S), ranked = wantRanked && !!lad;
  $('#sumStatus').innerHTML = ranked ? '<span class="tag rk">Ranked</span>' : `<span class="tag">Casual</span> <span class="note">${wantRanked && !lad ? 'These rules play casual. ' : ''}Wins count, ratings don't move.</span>`;
  $('#sumList').innerHTML = rulesSummary(S).map(x => `<li>${esc(x)}</li>`).join('');
  const saved = app.settings.game.savedPresets ?? [];
  $('#saved').innerHTML = saved.map((p, i) => `<button data-saved="${i}">${esc(p.name)}</button>`).join('');
}

export function renderPresets() { render(); }

export function initSetup() {
  $('#modeCards').addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-wall]'); if (b) set({ wall: b.dataset.wall as WallMode }); });
  $('#form').addEventListener('change', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'setRanked') { wantRanked = t.checked; return render(); }
    const k = t.dataset.k as keyof TableSettings | undefined;
    if (!k) return;
    if (t.type === 'checkbox') return set({ [k]: t.checked } as any);
    if (k === 'name') return set({ name: t.value });
    set({ [k]: +t.value } as any);
  });
  $('#create').addEventListener('click', () => {
    const lvl = ($('#setDiff') as HTMLSelectElement | null)?.value ?? '1';
    const settings = { ...S, name: S.name || 'Tessera table', ranked: wantRanked && !!ladderFor(S) };
    void joinRoom(net.createTable(settings, (lvl === 'mix' ? 'mix' : +lvl) as BotLevel | 'mix'));
  });
  $('#saveForm').addEventListener('submit', e => {
    e.preventDefault();
    const name = $<HTMLInputElement>('#presetName').value.trim();
    if (!name) return;
    const list = [...(app.settings.game.savedPresets ?? []).filter(p => p.name !== name), { name, rules: { ...S } }].slice(-8);
    setSetting('game', 'savedPresets', list);
    $<HTMLInputElement>('#presetName').value = '';
    toast(`Saved "${name}"`);
    render();
  });
  $('#saved').addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-saved]');
    const p = b && app.settings.game.savedPresets?.[+b.dataset.saved!];
    if (p) { S = sanitizeTable(p.rules); render(); }
  });
  render();
}
