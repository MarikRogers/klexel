import { ICON } from './icons';

export type BenchMode = 'wrap' | 'neighbors' | 'seam';

export interface BenchBarDeps {
  /** z. B. „Kachel 1, 2" oder „Naht 0, 0 | 3, 1" */
  getTitle(): string;
  getMode(): BenchMode;
  setMode(m: 'wrap' | 'neighbors'): void;
  /** Plätze belegen: solange an, öffnet ein Tipp auf einen Platz das Mini-Blatt (nur Nachbarn) */
  getAssigning(): boolean;
  setAssigning(on: boolean): void;
  /** Übergang erzeugen (nur Naht) */
  blend(): void;
  close(): void;
}

export interface BenchBar {
  el: HTMLElement;
  setVisible(v: boolean): void;
  refresh(): void;
}

/** Leiste der Kachel-Werkbank: Titel, Wrap/Nachbarn (nur 3×3), Fertig. Sitzt wie die Auswahlleiste über der Fläche. */
export function createBenchBar(deps: BenchBarDeps): BenchBar {
  const el = document.createElement('div');
  el.id = 'benchbar';
  el.hidden = true;
  el.innerHTML = `
    <span class="benchbar-title"></span>
    <div class="benchbar-modes" role="group" aria-label="Werkbank-Ansicht">
      <button data-bench="wrap" title="Wrap: dieselbe Kachel 3×3">Wrap</button>
      <button data-bench="neighbors" title="Nachbarn: Kacheln ringsum">Nachbarn</button>
    </div>
    <button data-bench="assign" title="Plätze belegen: Platz antippen, dann Kachel wählen" aria-pressed="false">Plätze</button>
    <button data-bench="blend" title="Übergang erzeugen: die Naht mischen">Übergang</button>
    <button data-bench="done" class="benchbar-done" title="Werkbank schließen (Esc)">${ICON.check}<span>Fertig</span></button>`;

  const title = el.querySelector<HTMLElement>('.benchbar-title')!;
  const modes = el.querySelector<HTMLElement>('.benchbar-modes')!;
  const modeBtns = [...el.querySelectorAll<HTMLButtonElement>('.benchbar-modes button')];

  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!b || b.disabled) return;
    const a = b.dataset.bench;
    if (a === 'done') deps.close();
    else if (a === 'wrap' || a === 'neighbors') deps.setMode(a);
    else if (a === 'assign') deps.setAssigning(!deps.getAssigning());
    else if (a === 'blend') deps.blend();
  });

  function refresh(): void {
    const mode = deps.getMode();
    title.textContent = deps.getTitle();
    modes.hidden = mode === 'seam';
    const assign = el.querySelector<HTMLButtonElement>('[data-bench=assign]')!;
    assign.hidden = mode !== 'neighbors';
    el.querySelector<HTMLButtonElement>('[data-bench=blend]')!.hidden = mode !== 'seam';
    assign.classList.toggle('active', deps.getAssigning());
    assign.setAttribute('aria-pressed', String(deps.getAssigning()));
    modeBtns.forEach(b => {
      const on = b.dataset.bench === mode;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  document.getElementById('app')!.insertBefore(el, document.getElementById('bottom'));
  return { el, setVisible(v) { el.hidden = !v; }, refresh };
}
