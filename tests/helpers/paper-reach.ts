/** Measures where the sheets of an SVG drawing land: the outlines behind every <use>, through the transforms of the groups they sit in. */
type Matrix = readonly [number, number, number, number, number, number];
const NUMBER = /-?\d*\.?\d+/g;
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const attribute = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1] ?? '';
const matrixOf = (transform: string) => [...transform.matchAll(/(translate|rotate|scale)\(([^)]*)\)/g)].reduce<Matrix>((m, [, kind, list]) => {
  const v = (list.match(NUMBER) ?? []).map(Number);
  if (kind === 'translate') return times(m, [1, 0, 0, 1, v[0], v[1] ?? 0]);
  if (kind === 'scale') return times(m, [v[0], 0, 0, v[1] ?? v[0], 0, 0]);
  const cos = Math.cos((v[0] * Math.PI) / 180), sin = Math.sin((v[0] * Math.PI) / 180);
  return times(m, [cos, sin, -sin, cos, 0, 0]);
}, [1, 0, 0, 1, 0, 0]);

/** shadow: 0 for the paper itself; for a shadow, the height that made it, whose half is its blur. sheet: which outline it belongs to, in drawing order. fill: its colour. */
export type OutlinePoint = {x: number; y: number; shadow: number; sheet: number; fill: string};
/** Every corner of every sheet and shadow, in the drawing's own coordinates. What a sheet clips (its print) is left out; the window cut out of a frame is not a sheet. */
export const outlinePoints = (svg: string): OutlinePoint[] => {
  const shapes = new Map([...svg.matchAll(/<path id="([^"]+)" d="([^"]+)"/g)].map((m) => [m[1], m[2]]));
  const found: OutlinePoint[] = [], stack: Matrix[] = [[1, 0, 0, 1, 0, 0]], clipped: boolean[] = [];
  let hidden = 0, sheet = 0;
  for (const [tag, close, name] of svg.matchAll(/<(\/?)([a-zA-Z]+)[^>]*>/g)) {
    if (name === 'defs') { hidden += close ? -1 : 1; continue; }
    if (hidden) continue;
    if (name === 'g') {
      if (close) { stack.pop(); clipped.pop(); continue; }
      stack.push(times(stack[stack.length - 1], matrixOf(attribute(tag, 'transform'))));
      clipped.push(tag.includes('clip-path=') && !tag.includes('win)'));
      continue;
    }
    const shape = name === 'use' && !close && !clipped.includes(true) && !tag.includes('stroke=') ? shapes.get(attribute(tag, 'href').slice(1)) : undefined;
    if (!shape) continue;
    const m = times(stack[stack.length - 1], matrixOf(attribute(tag, 'transform'))), v = (shape.match(NUMBER) ?? []).map(Number), blur = /-[bB](\d+)\)/.exec(tag), fill = attribute(tag, 'fill');
    if (/[^MLz\d\s.-]/.test(shape)) continue; // a staple: drawn with curves, inside every sheet
    sheet++;
    for (let i = 0; i + 1 < v.length; i += 2) found.push({x: m[0] * v[i] + m[2] * v[i + 1] + m[4], y: m[1] * v[i] + m[3] * v[i + 1] + m[5], shadow: blur ? Number(blur[1]) / 10 : 0, sheet, fill});
  }
  return found;
};

export type Reach = {left: number; top: number; right: number; bottom: number};
/** Px the drawing goes past a box on each side. withShadow counts 1.7 blurs, past which a shadow is under 2% dark. */
export const reachOf = (points: readonly OutlinePoint[], box: {x: number; y: number; width: number; height: number}, withShadow = false): Reach => {
  const out: Reach = {left: -1e9, top: -1e9, right: -1e9, bottom: -1e9};
  for (const {x, y, shadow} of points) {
    if (shadow && !withShadow) continue;
    const spread = shadow * 0.5 * 1.7;
    out.left = Math.max(out.left, box.x - x + spread);
    out.top = Math.max(out.top, box.y - y + spread);
    out.right = Math.max(out.right, x + spread - box.x - box.width);
    out.bottom = Math.max(out.bottom, y + spread - box.y - box.height);
  }
  return out;
};
