import { PixelDocument, blendOver } from '../model/Document';
import { History } from '../model/History';
import { Selection, SelectionMode } from '../model/Selection';
import { flipFloating, rotateFloating90 } from './transform';
import { scaleFloating } from './scale';
import type { Box } from './resizeBox';

export interface Floating { pixels: Uint32Array; mask: Uint8Array; w: number; h: number; x: number; y: number }
export interface Clip { pixels: Uint32Array; mask: Uint8Array; w: number; h: number }
export type LiftResult = 'ok' | 'locked' | 'hidden' | 'none';

function copyFloating(f: Floating): Floating {
  return { ...f, pixels: f.pixels.slice(), mask: f.mask.slice() };
}

export function undoAction(session: SelectionSession): 'cancel' | 'undo' {
  return session.isFloating ? 'cancel' : 'undo';
}

/**
 * Auswahl mit Schweben. Vertrag: Die UI soll commit() aufrufen, bevor Ebene oder Frame
 * gewechselt oder Fenster geöffnet werden; tut sie es nicht, bleibt die Sitzung konsistent
 * und schreibt in Ebene und Frame vom Anheben. Undo/Redo dürfen nicht bei offenem Strich
 * (isFloating) aufgerufen werden. reset() bricht einen offenen Strich ab.
 */
export class SelectionSession {
  // Während des Schwebens bleibt die Maske an der Ausgangsposition (für Abbrechen)
  private mask: Selection | null = null;
  private float: Floating | null = null;
  private liftTarget = { layerId: 0, frameId: 0 };
  private clipboard: Clip | null = null;
  private placed: Selection | null = null;
  /** Offene Stempel-Transaktion (stampBegin … stampEnd/stampCancel) */
  private stamping = false;

  constructor(private getDoc: () => PixelDocument, private getHistory: () => History) {}

  get selection(): Selection | null {
    const f = this.float;
    if (!f) return this.mask;
    if (!this.placed) {
      const doc = this.getDoc();
      this.placed = Selection.fromBox(doc.width, doc.height, f.mask, f.w, f.h, f.x, f.y);
    }
    return this.placed;
  }

  get floating(): Floating | null { return this.float; }
  get clip(): Clip | null { return this.clipboard; }
  get hasSelection(): boolean { return this.mask !== null || this.float !== null; }
  get isFloating(): boolean { return this.float !== null; }

  select(shape: Selection, mode: SelectionMode): void {
    this.commit();
    const base = this.mask ?? Selection.empty(shape.width, shape.height);
    const result = base.combine(shape, mode);
    this.mask = result.isEmpty() ? null : result;
  }

  selectAll(): void {
    this.commit();
    const doc = this.getDoc();
    this.mask = Selection.all(doc.width, doc.height);
  }

  deselect(): void {
    this.commit();
    this.mask = null;
  }

  hitTest(x: number, y: number): boolean {
    return this.selection?.contains(x, y) ?? false;
  }

  lift(): LiftResult {
    return this.liftPixels(true);
  }

  /** Hebt die Auswahl an; `clear` = false lässt die Quelle stehen (Duplizieren). */
  private liftPixels(clear: boolean): LiftResult {
    if (this.float) return 'ok';
    const mask = this.mask;
    const b = mask?.bounds();
    if (!mask || !b) return 'none';
    const doc = this.getDoc();
    const block = doc.drawBlockReason();
    if (block) return block;
    const history = this.getHistory();
    const cel = doc.cel(doc.activeId, doc.currentFrameId);
    const pixels = new Uint32Array(b.w * b.h);
    const fmask = new Uint8Array(b.w * b.h);
    history.begin();
    this.liftTarget = { layerId: doc.activeId, frameId: doc.currentFrameId };
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        if (!mask.contains(b.x + x, b.y + y)) continue;
        fmask[y * b.w + x] = 1;
        pixels[y * b.w + x] = cel?.[(b.y + y) * doc.width + b.x + x] ?? 0;
        if (clear) history.set(b.x + x, b.y + y, 0);
      }
    }
    this.float = { pixels, mask: fmask, w: b.w, h: b.h, x: b.x, y: b.y };
    this.placed = null;
    return 'ok';
  }

  moveBy(dx: number, dy: number): LiftResult {
    const r = this.lift();
    if (r !== 'ok' || !this.float) return r;
    this.float.x += dx;
    this.float.y += dy;
    this.placed = null;
    return 'ok';
  }

  commit(): void {
    const f = this.float;
    if (!f) return;
    const doc = this.getDoc();
    const history = this.getHistory();
    const base = doc.cel(this.liftTarget.layerId, this.liftTarget.frameId);
    for (let y = 0; y < f.h; y++) {
      for (let x = 0; x < f.w; x++) {
        const i = y * f.w + x;
        const px = f.pixels[i];
        if (f.mask[i] === 0 || (px & 255) === 0) continue;
        const tx = f.x + x;
        const ty = f.y + y;
        if (!doc.inBounds(tx, ty)) continue;
        history.set(tx, ty, blendOver(base?.[ty * doc.width + tx] ?? 0, px, 100));
      }
    }
    history.commit();
    const placed = this.selection!;
    this.mask = placed.isEmpty() ? null : placed;
    this.float = null;
    this.placed = null;
  }

  /**
   * Dupliziert ohne Loch. Nicht schwebend: hebt eine Kopie an, die Quelle bleibt. Schwebend: setzt ab
   * (ein Undo-Schritt) und lässt eine Kopie an derselben Stelle schweben; deren Absetzen ist ein weiterer Schritt.
   */
  duplicate(): LiftResult {
    const g = this.guard();
    if (g !== 'ok') return g;
    const f = this.float;
    if (!f) return this.liftPixels(false);
    const copy = copyFloating(f);
    const target = this.liftTarget; // Kopie gehört in dieselbe Ebene und denselben Frame wie das Original
    this.commit();
    this.getHistory().begin();
    this.liftTarget = target;
    this.float = copy;
    this.placed = null;
    return 'ok';
  }

  cancel(): void {
    if (!this.float) return;
    this.getHistory().cancel();
    this.float = null;
    this.placed = null;
  }

  flip(axis: 'h' | 'v'): LiftResult {
    return this.transform((f) => flipFloating(f, axis));
  }

  rotate90(): LiftResult {
    return this.transform(rotateFloating90);
  }

  /** Beginn einer Größenänderung: hebt bei Bedarf an und liefert eine Kopie der schwebenden Auswahl als Ausgangszustand. */
  beginScale(): { reason: LiftResult; base: Floating | null } {
    const g = this.guard();
    if (g !== 'ok') return { reason: g, base: null };
    const r = this.lift();
    if (r !== 'ok' || !this.float) return { reason: r, base: null };
    return { reason: 'ok', base: copyFloating(this.float) };
  }

  /** Ersetzt die schwebende Auswahl durch `base`, skaliert auf `box` (immer aus dem Ausgangszustand, nie kumulativ). */
  scaleTo(base: Floating, box: Box): void {
    if (!this.float) return;
    const s = scaleFloating(base, box.w, box.h);
    this.float = { pixels: s.pixels, mask: s.mask, w: box.w, h: box.h, x: box.x, y: box.y };
    this.placed = null;
  }

  /** Stellt den Ausgangszustand einer abgebrochenen Größenänderung wieder her. */
  restoreScale(base: Floating): void {
    if (!this.float) return;
    this.float = copyFloating(base);
    this.placed = null;
  }

  copy(): boolean {
    const clip = this.float ? this.clipFromFloating(this.float) : this.clipFromCel();
    if (!clip) return false;
    this.clipboard = clip;
    return true;
  }

  cut(): LiftResult {
    const r = this.guard();
    if (r !== 'ok') return r;
    this.copy();
    return this.delete();
  }

  delete(): LiftResult {
    const r = this.guard();
    if (r !== 'ok') return r;
    const history = this.getHistory();
    if (this.float) {
      // Quelle bleibt gelöscht; die Maske bleibt an der aktuellen Position
      history.commit();
      const placed = this.selection!;
      this.mask = placed.isEmpty() ? null : placed;
      this.float = null;
      this.placed = null;
      return 'ok';
    }
    const doc = this.getDoc();
    const mask = this.mask!;
    history.begin();
    for (let y = 0; y < doc.height; y++) {
      for (let x = 0; x < doc.width; x++) {
        if (mask.contains(x, y)) history.set(x, y, 0);
      }
    }
    history.commit();
    return 'ok';
  }

  paste(centerX: number, centerY: number): LiftResult {
    const clip = this.clipboard;
    if (!clip) return 'none';
    const doc = this.getDoc();
    const block = doc.drawBlockReason();
    if (block) return block;
    this.commit();
    this.getHistory().begin();
    this.liftTarget = { layerId: doc.activeId, frameId: doc.currentFrameId };
    this.float = {
      pixels: clip.pixels.slice(),
      mask: clip.mask.slice(),
      w: clip.w,
      h: clip.h,
      x: Math.round(centerX - clip.w / 2) + 0,
      y: Math.round(centerY - clip.h / 2) + 0,
    };
    this.placed = null;
    return 'ok';
  }

  private guard(): LiftResult {
    if (!this.mask && !this.float) return 'none';
    return this.getDoc().drawBlockReason() ?? 'ok';
  }

  private transform(fn: (f: Floating) => Floating): LiftResult {
    const g = this.guard();
    if (g !== 'ok') return g;
    const r = this.lift();
    if (r !== 'ok' || !this.float) return r;
    this.float = fn(this.float);
    this.placed = null;
    return 'ok';
  }

  private clipFromFloating(f: Floating): Clip {
    return { pixels: f.pixels.slice(), mask: f.mask.slice(), w: f.w, h: f.h };
  }

  private clipFromCel(): Clip | null {
    const mask = this.mask;
    const b = mask?.bounds();
    if (!mask || !b) return null;
    const doc = this.getDoc();
    const cel = doc.cel(doc.activeId, doc.currentFrameId);
    const pixels = new Uint32Array(b.w * b.h);
    const cmask = new Uint8Array(b.w * b.h);
    for (let y = 0; y < b.h; y++) {
      for (let x = 0; x < b.w; x++) {
        if (!mask.contains(b.x + x, b.y + y)) continue;
        cmask[y * b.w + x] = 1;
        pixels[y * b.w + x] = cel?.[(b.y + y) * doc.width + b.x + x] ?? 0;
      }
    }
    return { pixels, mask: cmask, w: b.w, h: b.h };
  }

  /**
   * Beginnt einen Stempelzug: setzt eine schwebende Auswahl ab und öffnet eine History-Transaktion.
   * Alle stampAt bis stampEnd bilden einen Undo-Schritt. Die Auswahlmaske bleibt unverändert.
   */
  stampBegin(): LiftResult {
    if (!this.clipboard) return 'none';
    const block = this.getDoc().drawBlockReason();
    if (block) return block;
    this.commit();
    this.getHistory().begin();
    this.stamping = true;
    return 'ok';
  }

  /** Setzt die Zwischenablage mit linker oberer Ecke bei (x, y): Maske und Blending wie beim Absetzen. */
  stampAt(x: number, y: number): void {
    const clip = this.clipboard;
    if (!this.stamping || !clip) return;
    const doc = this.getDoc();
    const history = this.getHistory();
    const cel = doc.cel(doc.activeId, doc.currentFrameId);
    for (let cy = 0; cy < clip.h; cy++) {
      for (let cx = 0; cx < clip.w; cx++) {
        const i = cy * clip.w + cx;
        const px = clip.pixels[i];
        if (clip.mask[i] === 0 || (px & 255) === 0) continue;
        const tx = x + cx, ty = y + cy;
        if (!doc.inBounds(tx, ty)) continue;
        history.set(tx, ty, blendOver(cel?.[ty * doc.width + tx] ?? 0, px, 100));
      }
    }
  }

  /** Schließt den Stempelzug ab; true, wenn ein Undo-Schritt entstanden ist. */
  stampEnd(): boolean {
    if (!this.stamping) return false;
    this.stamping = false;
    return this.getHistory().commit();
  }

  /** Verwirft den Stempelzug (z. B. zweiter Finger) ohne Spuren in Bild und History. */
  stampCancel(): void {
    if (!this.stamping) return;
    this.stamping = false;
    this.getHistory().cancel();
  }

  get isStamping(): boolean { return this.stamping; }

  reset(): void {
    const history = this.getHistory();
    this.stamping = false;
    if (history.strokeOpen) history.cancel();
    this.mask = null;
    this.float = null;
    this.placed = null;
  }
}
