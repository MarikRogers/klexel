/** Werkzeuge, die mit der aktuellen Farbe malen; nach der Pipette wird zum zuletzt benutzten davon gewechselt. */
export const PAINT_TOOLS = ['pen', 'fill', 'line', 'rect', 'ellipse'] as const;
export type PaintTool = typeof PAINT_TOOLS[number];

export function isPaintTool(t: string): t is PaintTool {
  return (PAINT_TOOLS as readonly string[]).includes(t);
}
