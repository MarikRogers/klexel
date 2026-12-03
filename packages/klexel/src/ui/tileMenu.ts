export type TileMenuChoice = 'bench' | 'wrap' | 'seamRight' | 'seamDown';

export interface TileMenuOptions {
  title: string;
  /** Passt die 3×3-Werkbank auf die Zeichenfläche? Sonst ist „Werkbank öffnen“ ausgegraut. */
  benchFits: boolean;
}

/** Kachelmenü (Kontextmenü auf einer Kachel): Werkbank, Wrap-Vorschau, Naht rechts/unten. Ergebnis null = Abbrechen. */
export function createTileMenu(): { open(o: TileMenuOptions): Promise<TileMenuChoice | null>; readonly isOpen: boolean } {
  const dlg = document.createElement('dialog');
  dlg.id = 'tileMenuDlg';
  dlg.innerHTML = `
    <div class="tm">
      <h2></h2>
      <button type="button" data-tm="bench">Werkbank öffnen<small class="tm-hint">zu wenig Platz</small></button>
      <button type="button" data-tm="wrap">Wrap-Vorschau</button>
      <button type="button" data-tm="seamRight">Naht rechts mit …</button>
      <button type="button" data-tm="seamDown">Naht unten mit …</button>
      <button type="button" data-tm="cancel" class="tm-cancel">Abbrechen</button>
    </div>`;
  document.getElementById('app')!.appendChild(dlg);
  const title = dlg.querySelector('h2')!;
  const benchBtn = dlg.querySelector<HTMLButtonElement>('[data-tm=bench]')!;
  const hint = dlg.querySelector<HTMLElement>('.tm-hint')!;

  let resolve: ((c: TileMenuChoice | null) => void) | null = null;
  function finish(c: TileMenuChoice | null): void {
    const r = resolve;
    resolve = null;
    if (dlg.open) dlg.close();
    r?.(c);
  }

  dlg.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    const a = b.dataset.tm;
    finish(a === 'cancel' ? null : (a as TileMenuChoice));
  });
  // Esc; ein verspätetes close-Ereignis eines vorigen Öffnens trifft auf einen offenen Dialog und zählt nicht
  dlg.addEventListener('close', () => { if (resolve && !dlg.open) finish(null); });

  return {
    open(o) {
      if (resolve) finish(null);
      title.textContent = o.title;
      benchBtn.disabled = !o.benchFits;
      hint.hidden = o.benchFits;
      dlg.showModal();
      return new Promise(res => { resolve = res; });
    },
    get isOpen() { return dlg.open; },
  };
}
