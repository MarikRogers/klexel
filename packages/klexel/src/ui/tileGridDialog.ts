import { MAX_SIZE } from '../model/Document';
import { TILE_PRESETS, parseTileGrid, type SnapMode, type TileGrid } from '../tiles/grid';

export interface TileGridDialogDeps {
  get(): TileGrid;
  /** Übernimmt ein geprüftes Raster (zeichnet neu und speichert) */
  set(g: TileGrid): void;
}

const SNAP_LABELS: Array<[SnapMode, string]> = [['off', 'Aus'], ['magnet', 'Magnetisch'], ['hard', 'Hart']];

/**
 * Wandelt die Eingaben des Dialogs in ein Raster um; null, wenn eine Zahl ungültig ist.
 * Leere oder gebrochene Eingaben sind ungültig, der Versatz wird normalisiert (parseTileGrid).
 */
export function gridFromInputs(base: TileGrid, v: { w: string; h: string; ox: string; oy: string }): TileGrid | null {
  const num = (s: string) => (/^-?\d+$/.test(s.trim()) ? Number(s) : NaN);
  return parseTileGrid({ ...base, w: num(v.w), h: num(v.h), ox: num(v.ox), oy: num(v.oy) });
}

/** Einstellungen des Kachel-Rasters: an/aus, Vorgaben, Größe, Versatz, Einrasten. Änderungen wirken sofort. */
export function createTileGridDialog(deps: TileGridDialogDeps): { open(): void } {
  const dlg = document.createElement('dialog');
  dlg.id = 'tileDlg';
  dlg.setAttribute('aria-label', 'Kachel-Raster');
  dlg.innerHTML = `
    <form method="dialog" class="tg">
      <h2>Kachel-Raster</h2>
      <label class="tg-on"><input type="checkbox" data-f="on" /> Raster anzeigen</label>
      <div class="tg-group" role="group" aria-label="Vorgaben">
        ${TILE_PRESETS.map(n => `<button type="button" data-preset="${n}">${n}×${n}</button>`).join('')}
      </div>
      <div class="tg-grid">
        <label>Breite <input type="number" inputmode="numeric" min="1" max="${MAX_SIZE}" data-f="w" /></label>
        <label>Höhe <input type="number" inputmode="numeric" min="1" max="${MAX_SIZE}" data-f="h" /></label>
        <label>Versatz X <input type="number" inputmode="numeric" min="0" data-f="ox" /></label>
        <label>Versatz Y <input type="number" inputmode="numeric" min="0" data-f="oy" /></label>
      </div>
      <div class="tg-label">Einrasten</div>
      <div class="tg-group" role="radiogroup" aria-label="Einrasten">
        ${SNAP_LABELS.map(([m, l]) => `<button type="button" role="radio" data-snap="${m}">${l}</button>`).join('')}
      </div>
      <button class="tg-close">Fertig</button>
    </form>`;
  document.getElementById('app')!.appendChild(dlg);

  const field = (f: string) => dlg.querySelector<HTMLInputElement>(`[data-f="${f}"]`)!;
  const on = field('on'), w = field('w'), h = field('h'), ox = field('ox'), oy = field('oy');
  const presets = [...dlg.querySelectorAll<HTMLButtonElement>('[data-preset]')];
  const snaps = [...dlg.querySelectorAll<HTMLButtonElement>('[data-snap]')];

  /** Zeigt den aktuellen Stand; `keepNumbers` lässt die Zahlenfelder in Ruhe (während der Eingabe) */
  function show(g: TileGrid, keepNumbers = false): void {
    on.checked = g.on;
    if (!keepNumbers) { w.value = String(g.w); h.value = String(g.h); ox.value = String(g.ox); oy.value = String(g.oy); }
    ox.max = String(g.w - 1); oy.max = String(g.h - 1);
    for (const b of presets) b.classList.toggle('active', g.w === +b.dataset.preset! && g.h === +b.dataset.preset!);
    for (const b of snaps) { const a = b.dataset.snap === g.snap; b.classList.toggle('active', a); b.setAttribute('aria-checked', String(a)); }
    for (const i of [w, h, ox, oy]) i.classList.remove('invalid');
  }

  function apply(g: TileGrid, keepNumbers = false): void { deps.set(g); show(g, keepNumbers); }

  // Zahlen: bei jeder Eingabe übernehmen, wenn gültig; beim Verlassen normalisiert anzeigen (z. B. Versatz)
  for (const i of [w, h, ox, oy]) {
    i.addEventListener('input', () => {
      const g = gridFromInputs(deps.get(), { w: w.value, h: h.value, ox: ox.value, oy: oy.value });
      if (g) apply(g, true); else i.classList.add('invalid');
    });
    i.addEventListener('change', () => show(deps.get()));
  }
  on.addEventListener('change', () => apply({ ...deps.get(), on: on.checked }));
  for (const b of presets) b.addEventListener('click', () => {
    const n = +b.dataset.preset!;
    const g = parseTileGrid({ ...deps.get(), w: n, h: n });
    if (g) apply(g);
  });
  for (const b of snaps) b.addEventListener('click', () => apply({ ...deps.get(), snap: b.dataset.snap as SnapMode }));

  return {
    open() { show(deps.get()); dlg.showModal(); },
  };
}
