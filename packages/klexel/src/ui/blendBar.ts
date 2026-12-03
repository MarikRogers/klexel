import type { BlendPattern, BlendSides } from '../tiles/blend';
import { ICON } from './icons';

export interface BlendBarState {
  width: number;
  maxWidth: number;
  pattern: BlendPattern;
  sides: BlendSides;
  /** down = A oben, B unten (Beschriftung der Seiten) */
  axis: 'right' | 'down';
}

export interface BlendBarDeps {
  get(): BlendBarState | null;
  setWidth(n: number): void;
  setPattern(p: BlendPattern): void;
  setSides(s: BlendSides): void;
  /** Neuer Seed (Rauschen, Stufen) */
  dice(): void;
  cancel(): void;
  apply(): void;
}

export interface BlendBar {
  el: HTMLElement;
  setVisible(v: boolean): void;
  refresh(): void;
}

const PATTERNS: Array<[BlendPattern, string, string]> = [
  ['bayer2', '2×2', 'Bayer-Dithering 2×2'],
  ['bayer4', '4×4', 'Bayer-Dithering 4×4'],
  ['noise', 'Rauschen', 'Rauschen (Würfeln für eine neue Variante)'],
  ['steps', 'Stufen', 'Stufen: gezackte Kante (Würfeln für eine neue Variante)'],
];

/** Leiste „Übergang erzeugen“: ersetzt die Werkbank-Leiste, solange die Vorschau läuft. */
export function createBlendBar(deps: BlendBarDeps): BlendBar {
  const el = document.createElement('div');
  el.id = 'blendbar';
  el.hidden = true;
  el.setAttribute('role', 'toolbar');
  el.setAttribute('aria-label', 'Übergang');
  el.innerHTML = `
    <span class="blendbar-title">Übergang</span>
    <div class="blendbar-group" role="group" aria-label="Breite je Seite">
      <button type="button" data-bl="minus" title="Schmaler" aria-label="Schmaler">−</button>
      <output class="blendbar-width" aria-label="Breite je Seite"></output>
      <button type="button" data-bl="plus" title="Breiter" aria-label="Breiter">+</button>
    </div>
    <div class="blendbar-group" role="radiogroup" aria-label="Welche Kachel ändern">
      <button type="button" role="radio" data-side="a"></button>
      <button type="button" role="radio" data-side="both" title="Beide Kacheln ändern">beide</button>
      <button type="button" role="radio" data-side="b"></button>
    </div>
    <div class="blendbar-group" role="radiogroup" aria-label="Muster">
      ${PATTERNS.map(([p, l, t]) => `<button type="button" role="radio" data-pattern="${p}" title="${t}">${l}</button>`).join('')}
    </div>
    <button type="button" data-bl="dice" title="Neue Variante">Würfeln</button>
    <div class="blendbar-group blendbar-end">
      <button type="button" data-bl="cancel" title="Verwerfen (Esc)" aria-label="Abbrechen">${ICON.close}<span class="blendbar-text">Abbrechen</span></button>
      <button type="button" data-bl="apply" class="blendbar-apply" title="In die Kacheln schreiben" aria-label="Übernehmen">${ICON.check}<span class="blendbar-text">Übernehmen</span></button>
    </div>`;

  const width = el.querySelector<HTMLOutputElement>('.blendbar-width')!;
  const btn = (sel: string) => el.querySelector<HTMLButtonElement>(sel)!;

  el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    const s = deps.get();
    if (!b || b.disabled || !s) return;
    if (b.dataset.pattern) deps.setPattern(b.dataset.pattern as BlendPattern);
    else if (b.dataset.side) deps.setSides(b.dataset.side as BlendSides);
    else if (b.dataset.bl === 'minus') deps.setWidth(s.width - 1);
    else if (b.dataset.bl === 'plus') deps.setWidth(s.width + 1);
    else if (b.dataset.bl === 'dice') deps.dice();
    else if (b.dataset.bl === 'cancel') deps.cancel();
    else if (b.dataset.bl === 'apply') deps.apply();
  });

  function refresh(): void {
    const s = deps.get();
    if (!s) return;
    width.textContent = String(s.width);
    btn('[data-bl=minus]').disabled = s.width <= 1;
    btn('[data-bl=plus]').disabled = s.width >= s.maxWidth;
    const [la, lb] = s.axis === 'right' ? ['links', 'rechts'] : ['oben', 'unten'];
    // Kurz „links“/„rechts“ (passt im Hochformat in eine Zeile); der Tooltip sagt „nur …“
    btn('[data-side=a]').textContent = la;
    btn('[data-side=a]').title = `Nur die Kachel ${la} ändern`;
    btn('[data-side=b]').textContent = lb;
    btn('[data-side=b]').title = `Nur die Kachel ${lb} ändern`;
    for (const b of el.querySelectorAll<HTMLButtonElement>('[data-side], [data-pattern]')) {
      const on = b.dataset.side ? b.dataset.side === s.sides : b.dataset.pattern === s.pattern;
      b.classList.toggle('active', on);
      b.setAttribute('aria-checked', String(on));
    }
    btn('[data-bl=dice]').hidden = s.pattern !== 'noise' && s.pattern !== 'steps';
  }

  document.getElementById('app')!.insertBefore(el, document.getElementById('bottom'));
  return { el, setVisible(v) { el.hidden = !v; }, refresh };
}
