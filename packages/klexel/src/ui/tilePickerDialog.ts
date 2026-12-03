import type { PixelDocument } from '../model/Document';
import { gridLines, tileRect, type TileGrid } from '../tiles/grid';
import { pickerTile, pickerScale, type TileRef } from '../tiles/bench';

export interface TilePickerOptions {
  doc: PixelDocument;
  grid: TileGrid;
  title: string;
  /** Button „Platz leeren“ anbieten */
  allowClear: boolean;
  /** Hervorgehobene Kachel (z. B. die aktuelle Belegung) */
  mark?: TileRef | null;
}

export type TilePick = TileRef | 'clear' | null;

/**
 * Mini-Blatt: das ganze Bild (aktueller Frame) mit Kachel-Raster; ein Tipp auf eine Kachel wählt sie.
 * Ergebnis: die Kachel, 'clear' („Platz leeren“) oder null (Abbrechen, Esc).
 */
export function createTilePickerDialog(): { open(o: TilePickerOptions): Promise<TilePick> } {
  const dlg = document.createElement('dialog');
  dlg.id = 'tilePickDlg';
  dlg.innerHTML = `
    <div class="tp">
      <h2></h2>
      <div class="tp-sheet"><canvas></canvas></div>
      <div class="tp-actions">
        <button type="button" data-tp="clear">Platz leeren</button>
        <button type="button" data-tp="cancel">Abbrechen</button>
      </div>
    </div>`;
  document.getElementById('app')!.appendChild(dlg);
  const title = dlg.querySelector('h2')!;
  const canvas = dlg.querySelector('canvas')!;
  const clearBtn = dlg.querySelector<HTMLButtonElement>('[data-tp=clear]')!;

  let resolve: ((p: TilePick) => void) | null = null;
  let current: { o: TilePickerOptions; scale: number } | null = null;

  function finish(p: TilePick): void {
    const r = resolve;
    resolve = null; current = null;
    if (dlg.open) dlg.close();
    r?.(p);
  }

  function draw(o: TilePickerOptions, scale: number): void {
    const { doc, grid } = o;
    const W = doc.width * scale, H = doc.height * scale;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = false;
    // Schachbrett, dann das Bild
    const cell = Math.max(scale * 2, 6);
    for (let y = 0; y * cell < H; y++) for (let x = 0; x * cell < W; x++) {
      ctx.fillStyle = (x + y) % 2 ? '#3a3a44' : '#2c2c34';
      ctx.fillRect(x * cell, y * cell, cell, cell);
    }
    const off = document.createElement('canvas');
    off.width = doc.width; off.height = doc.height;
    const img = new ImageData(doc.width, doc.height);
    const data = doc.composite();
    for (let i = 0; i < data.length; i++) {
      const c = data[i];
      img.data[i * 4] = c >>> 24; img.data[i * 4 + 1] = (c >>> 16) & 255; img.data[i * 4 + 2] = (c >>> 8) & 255; img.data[i * 4 + 3] = c & 255;
    }
    off.getContext('2d')!.putImageData(img, 0, 0);
    ctx.drawImage(off, 0, 0, W, H);
    // Kachel-Raster
    const { xs, ys } = gridLines(grid, doc.width, doc.height);
    ctx.strokeStyle = 'rgba(90,200,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const v of xs) { ctx.moveTo(v * scale + .5, 0); ctx.lineTo(v * scale + .5, H); }
    for (const v of ys) { ctx.moveTo(0, v * scale + .5); ctx.lineTo(W, v * scale + .5); }
    ctx.stroke();
    if (o.mark) {
      const r = tileRect(grid, o.mark.tx, o.mark.ty);
      ctx.strokeStyle = '#ffa300'; ctx.lineWidth = 2;
      ctx.strokeRect(r.x * scale + 1, r.y * scale + 1, r.w * scale - 2, r.h * scale - 2);
    }
  }

  // Nur ein Klick, der auch auf dem Mini-Blatt begonnen hat, wählt (kein Durchklicken der Geste, die den Dialog öffnete)
  let downOnSheet = false;
  canvas.addEventListener('pointerdown', () => { downOnSheet = true; });
  canvas.addEventListener('click', e => {
    const started = downOnSheet;
    downOnSheet = false;
    if (!current || !started) return;
    const rect = canvas.getBoundingClientRect();
    const { o, scale } = current;
    const t = pickerTile(o.grid, o.doc.width, o.doc.height, scale, e.clientX - rect.left, e.clientY - rect.top);
    if (t) finish(t);
  });
  clearBtn.addEventListener('click', () => finish('clear'));
  dlg.querySelector('[data-tp=cancel]')!.addEventListener('click', () => finish(null));
  // Esc. Das close-Ereignis kommt asynchron: Wurde der Dialog inzwischen neu geöffnet, gehört es zum vorigen Öffnen
  dlg.addEventListener('close', () => { if (resolve && !dlg.open) finish(null); });

  return {
    open(o) {
      if (resolve) finish(null);
      title.textContent = o.title;
      clearBtn.hidden = !o.allowClear;
      // Platz für das Bild: Dialogbreite und gut die Hälfte der Höhe
      const maxW = Math.min(window.innerWidth * 0.92, 560) - 32;
      const maxH = window.innerHeight * 0.6;
      const scale = pickerScale(o.doc.width, o.doc.height, maxW, maxH);
      current = { o, scale };
      downOnSheet = false;
      draw(o, scale);
      dlg.showModal();
      return new Promise<TilePick>(res => { resolve = res; });
    },
  };
}
