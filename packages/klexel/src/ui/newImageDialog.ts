import { TILE_PRESETS, type TileGrid } from '../tiles/grid';
import { MAX_SIZE } from '../model/Document';
import { newImageFromInputs, newImageHint, resizeDefaults, type NewImage, type NewImageInputs } from '../model/resize';

export interface NewImageDialogDeps {
  /** Größe und Raster des offenen Projekts (Vorbelegung für „Leinwand ändern") */
  getSize(): { width: number; height: number };
  getGrid(): TileGrid;
  /** Neues Projekt anlegen (das offene bleibt) */
  createNew(img: NewImage): void;
  /** Leinwand des offenen Projekts ändern, Inhalt behalten */
  resize(img: NewImage): void;
}

type Mode = 'new' | 'resize';
type Values = NewImageInputs & { tileset: boolean };
const FIELDS = ['w', 'h', 'tw', 'th', 'cols', 'rows'] as const;

/** Gültige Einzelzahl wie in newImageFromInputs (1..MAX_SIZE) */
const goodNum = (s: string) => /^\d+$/.test(s.trim()) && +s >= 1 && +s <= MAX_SIZE;

/**
 * Dialog „Neu": neues Projekt oder Leinwand des offenen Projekts ändern (Inhalt behalten, Anker oben links),
 * jeweils über Breite × Höhe oder als Tileset über Kachelgröße × Anzahl.
 */
export function createNewImageDialog(deps: NewImageDialogDeps): { open(): void } {
  const dlg = document.createElement('dialog');
  dlg.id = 'newDlg';
  dlg.setAttribute('aria-label', 'Neu');
  dlg.innerHTML = `
    <form method="dialog" class="ni">
      <h2>Neu</h2>
      <div class="ni-group" role="radiogroup" aria-label="Was anlegen">
        <button type="button" role="radio" data-mode="new">Neues Projekt</button>
        <button type="button" role="radio" data-mode="resize">Leinwand ändern</button>
      </div>
      <p class="ni-note" data-note="resize">Inhalt bleibt oben links; alle Ebenen und Frames. Rückgängig möglich.</p>
      <label class="ni-check"><input type="checkbox" data-f="tileset" /> Als Tileset</label>
      <div class="ni-grid" data-part="size">
        <label>Breite <input type="text" inputmode="numeric" data-f="w" /></label>
        <label>Höhe <input type="text" inputmode="numeric" data-f="h" /></label>
      </div>
      <div data-part="tiles" class="ni-tiles">
        <div class="ni-group" role="group" aria-label="Kachelgröße">
          ${TILE_PRESETS.map(n => `<button type="button" data-preset="${n}">${n}×${n}</button>`).join('')}
        </div>
        <div class="ni-grid">
          <label>Kachel B <input type="text" inputmode="numeric" data-f="tw" /></label>
          <label>Kachel H <input type="text" inputmode="numeric" data-f="th" /></label>
          <label>Spalten <input type="text" inputmode="numeric" data-f="cols" /></label>
          <label>Zeilen <input type="text" inputmode="numeric" data-f="rows" /></label>
        </div>
      </div>
      <p class="ni-hint" aria-live="polite"></p>
      <div class="row">
        <button type="button" data-act="cancel">Abbrechen</button>
        <button type="submit" value="ok" data-act="ok">Anlegen</button>
      </div>
    </form>`;
  document.getElementById('app')!.appendChild(dlg);

  const input = (f: string) => dlg.querySelector<HTMLInputElement>(`[data-f="${f}"]`)!;
  const tileset = input('tileset');
  const modeBtns = [...dlg.querySelectorAll<HTMLButtonElement>('[data-mode]')];
  const presets = [...dlg.querySelectorAll<HTMLButtonElement>('[data-preset]')];
  const sizePart = dlg.querySelector<HTMLElement>('[data-part=size]')!;
  const tilesPart = dlg.querySelector<HTMLElement>('[data-part=tiles]')!;
  const note = dlg.querySelector<HTMLElement>('[data-note=resize]')!;
  const hint = dlg.querySelector<HTMLElement>('.ni-hint')!;
  const ok = dlg.querySelector<HTMLButtonElement>('[data-act=ok]')!;

  let mode: Mode = 'new';
  // Werte je Modus: „Neues Projekt" merkt sich die letzte Eingabe, „Leinwand ändern" startet bei der jetzigen Größe
  let newValues: Values = { tileset: false, w: '32', h: '32', tw: '16', th: '16', cols: '4', rows: '4' };
  let resizeValues: Values = newValues;

  const read = (): Values => ({
    tileset: tileset.checked,
    w: input('w').value, h: input('h').value, tw: input('tw').value, th: input('th').value,
    cols: input('cols').value, rows: input('rows').value,
  });
  function write(v: Values): void {
    tileset.checked = v.tileset;
    for (const f of FIELDS) input(f).value = v[f];
  }
  const current = (): NewImage | null => newImageFromInputs(tileset.checked, read());

  function update(): void {
    const v = read();
    for (const b of modeBtns) {
      const on = b.dataset.mode === mode;
      b.classList.toggle('active', on); b.setAttribute('aria-checked', String(on));
    }
    note.hidden = mode !== 'resize';
    sizePart.hidden = v.tileset;
    tilesPart.hidden = !v.tileset;
    for (const b of presets) b.classList.toggle('active', v.tw.trim() === b.dataset.preset && v.th.trim() === b.dataset.preset);
    // Rot: ungültige Einzelzahl; bei gültigen Zahlen, aber zu großem Tileset, Spalten bzw. Zeilen
    const shown = v.tileset ? (['tw', 'th', 'cols', 'rows'] as const) : (['w', 'h'] as const);
    for (const f of FIELDS) input(f).classList.toggle('invalid', (shown as readonly string[]).includes(f) && !goodNum(v[f]));
    if (v.tileset && shown.every(f => goodNum(v[f]))) {
      input('cols').classList.toggle('invalid', +v.tw * +v.cols > MAX_SIZE);
      input('rows').classList.toggle('invalid', +v.th * +v.rows > MAX_SIZE);
    }
    const h = newImageHint(current(), mode === 'resize', deps.getSize());
    hint.textContent = h.text;
    hint.classList.toggle('warn', h.warn);
    ok.disabled = !h.ok;
    ok.textContent = mode === 'resize' ? 'Ändern' : 'Anlegen';
  }

  function setMode(m: Mode): void {
    if (m === mode) return;
    if (mode === 'new') newValues = read(); else resizeValues = read();
    mode = m;
    write(m === 'new' ? newValues : resizeValues);
    update();
  }

  for (const b of modeBtns) b.addEventListener('click', () => setMode(b.dataset.mode as Mode));
  for (const b of presets) b.addEventListener('click', () => { input('tw').value = input('th').value = b.dataset.preset!; update(); });
  dlg.addEventListener('input', update);
  dlg.querySelector('[data-act=cancel]')!.addEventListener('click', () => dlg.close('cancel'));
  // Enter in einem Feld löst den einzigen Submit-Button aus; gesperrt passiert nichts
  dlg.querySelector('form')!.addEventListener('submit', e => { if (ok.disabled) e.preventDefault(); });
  dlg.addEventListener('close', () => {
    if (dlg.returnValue !== 'ok') return;
    const img = current();
    if (mode === 'new') newValues = read();
    if (!img) return;
    if (mode === 'new') deps.createNew(img); else deps.resize(img);
  });

  return {
    open() {
      const { width, height } = deps.getSize();
      const d = resizeDefaults(width, height, deps.getGrid());
      resizeValues = { tileset: d.tileset, w: String(d.w), h: String(d.h), tw: String(d.tw), th: String(d.th), cols: String(d.cols), rows: String(d.rows) };
      mode = 'new';
      write(newValues);
      dlg.returnValue = '';
      update();
      dlg.showModal();
    },
  };
}
