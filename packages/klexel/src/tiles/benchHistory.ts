import { History } from '../model/History';
import type { Color, Layer, Frame, LayerProps, PixelDocument } from '../model/Document';
import type { TileGrid } from './grid';
import { benchSource, sameSource, fillBench, type BenchLayout } from './bench';

/**
 * History der Werkbank: Jeder Schreibzugriff mit Quelle geht in die echte History des Blatts und wird sofort in
 * alle Werkbank-Plätze mit derselben Quelle gespiegelt (Live-Wrap). Ein Strich ist damit ein Undo-Schritt im Blatt.
 * Schreibzugriffe ohne Quelle (leerer Platz, außerhalb des Bildes) landen nur in der Werkbank, damit Werkzeuge wie
 * der Flood-Fill konsistent lesen; beim Neufüllen (nach jedem Strich) verschwinden sie wieder.
 * Ebenen-, Frame- und Eigenschaftsänderungen sind in der Werkbank gesperrt und werfen.
 */
export class BenchHistory extends History {
  /** Werte vom Strichbeginn für Werkbank-Pixel ohne Quelle (Index im Werkbank-Cel) */
  private local: Map<number, Color> | null = null;
  /** Ebene des laufenden Strichs (wie History: die beim begin() aktive) */
  private strokeLayer = 0;

  constructor(
    private readonly bench: PixelDocument,
    private readonly sheet: PixelDocument,
    private readonly sheetHistory: History,
    private layout: BenchLayout,
    private readonly grid: TileGrid,
  ) {
    super(bench);
  }

  get currentLayout(): BenchLayout { return this.layout; }

  /** Belegung tauschen (gleiche Größe) und neu füllen */
  setLayout(layout: BenchLayout): void {
    this.layout = layout;
    this.refill();
  }

  /** Werkbank aus dem Blatt neu füllen */
  refill(): void {
    fillBench(this.layout, this.grid, this.sheet, this.bench);
  }

  private benchCel(): Uint32Array {
    return this.bench.ensureCel(this.local ? this.strokeLayer : this.bench.activeId, this.bench.currentFrameId);
  }

  override begin(): void {
    this.sheetHistory.begin();
    this.local = new Map();
    this.strokeLayer = this.bench.activeId;
  }

  override set(x: number, y: number, c: Color): boolean {
    if (!this.bench.inBounds(x, y)) return false;
    const s = benchSource(this.layout, this.grid, this.sheet.width, this.sheet.height, x, y);
    const cel = this.benchCel();
    if (!s) {
      const i = y * this.bench.width + x;
      const before = cel[i];
      if (before === c) return false;
      if (this.local && !this.local.has(i)) this.local.set(i, before);
      cel[i] = c;
      this.bench.touch(this.bench.currentFrameId);
      return true;
    }
    const changed = this.sheetHistory.set(s.x, s.y, c);
    // Immer den tatsächlichen Blatt-Wert spiegeln, auch ohne Änderung: Blatt und Werkbank können so nicht
    // auseinanderlaufen (sonst fände der Flood-Fill dasselbe Zielpixel immer wieder)
    this.mirror(cel, s.x, s.y, this.sheetValue(s.x, s.y));
    return changed;
  }

  override unset(x: number, y: number): boolean {
    if (!this.local || !this.bench.inBounds(x, y)) return false;
    const s = benchSource(this.layout, this.grid, this.sheet.width, this.sheet.height, x, y);
    const cel = this.benchCel();
    if (!s) {
      const i = y * this.bench.width + x;
      if (!this.local.has(i)) return false;
      cel[i] = this.local.get(i)!;
      this.local.delete(i);
      this.bench.touch(this.bench.currentFrameId);
      return true;
    }
    if (!this.sheetHistory.unset(s.x, s.y)) return false;
    this.mirror(cel, s.x, s.y, this.sheetValue(s.x, s.y));
    return true;
  }

  /** Pixel der bearbeiteten Ebene im Blatt. Der Strich schreibt in den Frame vom Strichbeginn; das ist der
   * angezeigte, denn Frames sind in der Werkbank gesperrt. */
  private sheetValue(sx: number, sy: number): Color {
    const layer = this.local ? this.strokeLayer : this.sheet.activeId;
    return this.sheet.cel(layer, this.sheet.currentFrameId)?.[sy * this.sheet.width + sx] ?? 0;
  }

  private mirror(cel: Uint32Array, sx: number, sy: number, c: Color): void {
    for (const [bx, by] of sameSource(this.layout, this.grid, this.sheet.width, this.sheet.height, sx, sy)) {
      cel[by * this.bench.width + bx] = c;
    }
    this.bench.touch(this.bench.currentFrameId);
  }

  /** Schließt den Strich ab und füllt neu: Pixel ohne Quelle verschwinden wieder */
  override commit(): boolean {
    this.local = null;
    const pushed = this.sheetHistory.commit();
    this.refill();
    return pushed;
  }

  override cancel(): void {
    this.local = null;
    this.sheetHistory.cancel();
    this.refill();
  }

  override dropLast(): boolean {
    const r = this.sheetHistory.dropLast();
    this.refill();
    return r;
  }

  // Ein resize im Blatt-Stapel würde die Quellgröße unter der Werkbank ändern: davor anhalten
  override undo(): boolean {
    if (this.sheetHistory.undoResizes) return false;
    const r = this.sheetHistory.undo();
    this.refill();
    return r;
  }

  override redo(): boolean {
    if (this.sheetHistory.redoResizes) return false;
    const r = this.sheetHistory.redo();
    this.refill();
    return r;
  }

  override get strokeOpen(): boolean { return this.sheetHistory.strokeOpen; }
  override get canUndo(): boolean { return this.sheetHistory.canUndo && !this.sheetHistory.undoResizes; }
  override get canRedo(): boolean { return this.sheetHistory.canRedo && !this.sheetHistory.redoResizes; }

  // Ohne offene Änderung tun beide nichts; der Undo-Button ruft commitProps() vor jedem Undo
  override commitProps(): boolean { return this.sheetHistory.commitProps(); }
  override cancelProps(): void { this.sheetHistory.cancelProps(); }

  private blocked(): never {
    throw new Error('In der Werkbank sind Ebenen, Frames und die Leinwandgröße gesperrt');
  }
  override resize(_w: number, _h: number): boolean { return this.blocked(); }
  override addLayer(): Layer | null { return this.blocked(); }
  override duplicateLayer(): Layer | null { return this.blocked(); }
  override removeLayer(): boolean { return this.blocked(); }
  override moveActive(_delta: 1 | -1): boolean { return this.blocked(); }
  override mergeDown(): boolean { return this.blocked(); }
  override addFrame(): Frame | null { return this.blocked(); }
  override duplicateFrame(): Frame | null { return this.blocked(); }
  override removeFrame(): boolean { return this.blocked(); }
  override moveFrame(_delta: 1 | -1): boolean { return this.blocked(); }
  override renameFrame(_id: number, _name: string): boolean { return this.blocked(); }
  override setProps(_id: number, _props: Partial<LayerProps>): boolean { return this.blocked(); }
  override previewProps(_id: number, _props: Partial<LayerProps>): void { this.blocked(); }
}
