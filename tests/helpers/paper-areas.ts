// Which sheet of a drawing lies under an area, and how text reads on it.
import type {OutlinePoint} from './paper-reach';

/** Sheets laid over an area: the outlines, in drawing order, that hold all four of its corners. */
export const holds = (points: readonly {x: number; y: number}[], x: number, y: number) => {
  let inside = false;
  points.forEach((a, i) => {
    const b = points[(i + 1) % points.length];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  });
  return inside;
};
export const corners = ({x, y, width, height}: {x: number; y: number; width: number; height: number}) => [[x, y], [x + width, y], [x + width, y + height], [x, y + height]];

/** WCAG contrast of two opaque colors. */
export const contrast = (a: string, b: string) => {
  const luminance = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((sum, c, i) => sum + c * [0.2126, 0.7152, 0.0722][i], 0);
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};
export const spanOf = (sheet: readonly {x: number}[]) => Math.max(...sheet.map((p) => p.x)) - Math.min(...sheet.map((p) => p.x));
export const runs = (points: readonly OutlinePoint[]) => {
  const sheets: OutlinePoint[][] = [];
  points.forEach((point, i) => (i && points[i - 1].sheet === point.sheet ? sheets[sheets.length - 1].push(point) : sheets.push([point])));
  return sheets;
};
