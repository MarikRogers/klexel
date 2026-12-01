import { describe, it, expect } from 'vitest';
import { isPaintTool } from './paintTools';

describe('isPaintTool', () => {
  it('Stift, Füllen und Formen malen mit Farbe', () => {
    for (const t of ['pen', 'fill', 'line', 'rect', 'ellipse']) expect(isPaintTool(t)).toBe(true);
  });
  it('Radierer, Pipette und Auswahl zählen nicht', () => {
    for (const t of ['eraser', 'picker', 'select', '']) expect(isPaintTool(t)).toBe(false);
  });
});
