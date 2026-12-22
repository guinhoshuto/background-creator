import assert from 'node:assert/strict';
import {circlePath} from '../../src/overlays/corner-store/ink';
import {samplePath, type Point} from '../../src/overlays/corner-store/parts';

/** Reads the shapes of a Corner Store SVG text and tells which of them paint on an area kept blank for text. */

export type Area = {x: number; y: number; width: number; height: number};

type Matrix = readonly [number, number, number, number, number, number];
const times = ([a, b, c, d, e, f]: Matrix, [g, h, i, j, k, l]: Matrix): Matrix =>
  [a * g + c * h, b * g + d * h, a * i + c * j, b * i + d * j, a * k + c * l + e, b * k + d * l + f];
const matrixOf = (transform: string) => [...transform.matchAll(/(\w+)\(([^)]+)\)/g)].reduce<Matrix>((sum, [, name, values]) => {
  const v = values!.trim().split(/[\s,]+/).map(Number), turn = (v[0]! * Math.PI) / 180;
  if (name === 'matrix') return times(sum, v as unknown as Matrix);
  if (name === 'translate') return times(sum, [1, 0, 0, 1, v[0]!, v[1] ?? 0]);
  if (name === 'scale') return times(sum, [v[0]!, 0, 0, v[1] ?? v[0]!, 0, 0]);
  assert.equal(name, 'rotate');
  return times(sum, [Math.cos(turn), Math.sin(turn), -Math.sin(turn), Math.cos(turn), 0, 0]);
}, [1, 0, 0, 1, 0, 0]);

/** Whether the segment comes within `reach` px of the area (measured on x and y, so never less than the distance). */
const touches = (area: Area, [x0, y0]: Point, [x1, y1]: Point, reach: number) => {
  let from = 0, to = 1;
  for (const [at, step, min, max] of [[x0, x1 - x0, area.x - reach, area.x + area.width + reach], [y0, y1 - y0, area.y - reach, area.y + area.height + reach]] as const) {
    if (step === 0) {
      if (at <= min || at >= max) return false;
      continue;
    }
    const a = (min - at) / step, b = (max - at) / step;
    from = Math.max(from, Math.min(a, b));
    to = Math.min(to, Math.max(a, b));
  }
  return from < to || (from === to && x0 === x1 && y0 === y1);
};
const inside = ([x, y]: Point, line: readonly Point[]) => line.reduce((odd, [x1, y1], i) => {
  const [x0, y0] = line[(i || line.length) - 1]!;
  return (y0 > y) !== (y1 > y) && x < x0 + ((x1 - x0) * (y - y0)) / (y1 - y0) ? !odd : odd;
}, false);
/** `samplePath` does not read `t`: one bend after another, with the second control point written out. */
const plain = (d: string) => d.replaceAll(/q(-?[\d.]+) (-?[\d.]+) (-?[\d.]+) (-?[\d.]+)t/g, (_, a, b, x, y) => `q${a} ${b} ${x} ${y}q${x - a} ${y - b} `);
/** Whether an outline paints on the area: its line, `width` wide, or its fill. */
const paints = (area: Area, d: string, matrix: Matrix, width: number, filled: boolean) => {
  const [a, b, c, e, x, y] = matrix, reach = (width / 2) * Math.max(Math.hypot(a, b), Math.hypot(c, e));
  return samplePath(plain(d)).some((raw) => {
    const line = raw.map(([u, v]): Point => [a * u + c * v + x, b * u + e * v + y]);
    if (line.some((to, i) => touches(area, line[Math.max(0, i - 1)]!, to, reach))) return true;
    // No line crosses it: the area is all inside or all outside.
    return filled && inside([area.x + area.width / 2, area.y + area.height / 2], line);
  });
};

/** Every shape of an SVG text that paints on the area, by its tag. An ellipse counts as the circle around it. */
export const paintedOn = (area: Area, svg: string) => {
  const clips = new Map([...svg.matchAll(/<clipPath id="([^"]+)"><path (?:clip-rule="evenodd" )?d="([^"]+)"\/><\/clipPath>/g)].map(([, id, d]) => [id!, d!]));
  const stack: {matrix: Matrix; hidden: boolean}[] = [{matrix: [1, 0, 0, 1, 0, 0], hidden: false}], found: string[] = [];
  for (const [tag, close, name] of svg.replaceAll(/<clipPath.*?<\/clipPath>/gs, '').matchAll(/<(\/?)(\w+)[^>]*>/g)) {
    if (close) { stack.pop(); continue; }
    const read = (key: string) => new RegExp(` ${key}="([^"]*)"`).exec(tag)?.[1], number = (key: string) => Number(read(key) ?? 0);
    const outer = stack.at(-1)!, matrix = times(outer.matrix, matrixOf(read('transform') ?? ''));
    if (name === 'g') {
      const clip = read('clip-path');
      stack.push({matrix, hidden: outer.hidden || (clip !== undefined && !paints(area, clips.get(clip.slice(5, -1))!, matrix, 0, true))});
      continue;
    }
    const d = name === 'path' ? read('d')!
      : name === 'rect' ? `M${number('x')} ${number('y')}h${number('width')}v${number('height')}h${-number('width')}z`
        : circlePath(number('cx'), number('cy'), Math.max(number('r'), number('rx'), number('ry')));
    const filled = read('fill') !== 'none', width = read('stroke') === 'none' ? 0 : number('stroke-width');
    if (!outer.hidden && paints(area, d, matrix, width, filled)) found.push(tag.slice(0, 120));
  }
  assert.equal(stack.length, 1, 'a group is left open');
  return found;
};
