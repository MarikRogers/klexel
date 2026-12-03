import { PixelDocument } from '../model/Document';
import type { TileGrid } from '../tiles/grid';
import { wrapLayout, benchSize, fillBench, pickerScale, type TileRef } from '../tiles/bench';

/** Wrap-Vorschau: die Kachel 3×3 (Gesamtbild, aktueller Frame), nur ansehen. */
export function createWrapPreview(): { open(sheet: PixelDocument, grid: TileGrid, t: TileRef): void } {
  const dlg = document.createElement('dialog');
  dlg.id = 'wrapDlg';
  dlg.innerHTML = `
    <form method="dialog" class="wp">
      <h2></h2>
      <div class="wp-view"><canvas></canvas></div>
      <button class="wp-close">Schließen</button>
    </form>`;
  document.getElementById('app')!.appendChild(dlg);
  const title = dlg.querySelector('h2')!;
  const canvas = dlg.querySelector('canvas')!;

  return {
    open(sheet, grid, t) {
      const layout = wrapLayout(t);
      const size = benchSize(layout, grid);
      const tmp = new PixelDocument(size.width, size.height);
      fillBench(layout, grid, sheet, tmp);
      const scale = pickerScale(size.width, size.height, Math.min(window.innerWidth * 0.92, 560) - 32, window.innerHeight * 0.6);
      const W = size.width * scale, H = size.height * scale, dpr = window.devicePixelRatio || 1;
      canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
      canvas.style.width = `${W}px`; canvas.style.height = `${H}px`;
      const ctx = canvas.getContext('2d')!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
      const cell = Math.max(scale * 2, 6);
      for (let y = 0; y * cell < H; y++) for (let x = 0; x * cell < W; x++) {
        ctx.fillStyle = (x + y) % 2 ? '#3a3a44' : '#2c2c34';
        ctx.fillRect(x * cell, y * cell, cell, cell);
      }
      const off = document.createElement('canvas');
      off.width = size.width; off.height = size.height;
      const img = new ImageData(size.width, size.height);
      const data = tmp.composite();
      for (let i = 0; i < data.length; i++) {
        const c = data[i];
        img.data[i * 4] = c >>> 24; img.data[i * 4 + 1] = (c >>> 16) & 255; img.data[i * 4 + 2] = (c >>> 8) & 255; img.data[i * 4 + 3] = c & 255;
      }
      off.getContext('2d')!.putImageData(img, 0, 0);
      ctx.drawImage(off, 0, 0, W, H);
      title.textContent = `Wrap-Vorschau: Kachel ${t.tx}, ${t.ty}`;
      dlg.showModal();
    },
  };
}
