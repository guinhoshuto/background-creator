import assert from 'node:assert/strict';

type Point = readonly [number, number];
type Stroke = {stroke: string; width: number};

/** How far a point is from a closed line, by its nearest stretch. */
const distanceTo = (line: readonly Point[], [x, y]: Point) => Math.min(...line.slice(1).map(([bx, by], i) => {
  const [ax, ay] = line[i]!, dx = bx - ax, dy = by - ay, length = dx * dx + dy * dy;
  const t = length === 0 ? 0 : Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / length));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}));

/**
 * The two strokes of light on a wax seal of RD-03, on the drawn points: each at its approved angles, along the edge
 * and on the coral alone. On a plain circle, as first approved, they covered the ink where the edge dips (2026-12-22).
 */
export const assertWaxGlints = (glints: readonly (Stroke & {points: readonly Point[]})[], edge: readonly Point[], centre: Point, radius: number, label: string) => {
  const polar = ([x, y]: Point) => ({angle: Math.atan2(y - centre[1], x - centre[0]) * 180 / Math.PI, reach: Math.hypot(x - centre[0], y - centre[1])});
  assert.deepEqual(glints.map(({stroke, width}) => [stroke, width]), [['#FA9A7C', 5], ['#FA9A7C', 5]], label);
  [[-150, -118], [-110, -105]].forEach(([from, to], i) => {
    const {points} = glints[i]!;
    for (const [point, angle] of [[points[0]!, from!], [points.at(-1)!, to!]] as const) assert.ok(Math.abs(polar(point).angle - angle) < 0.05, `${label}: glint ${i} at ${polar(point).angle}°, not ${angle}°`);
    for (const point of points) {
      const {angle, reach} = polar(point), ink = distanceTo(edge, point) - 3 - 2.5, line = reach - 2.5 - (radius + 11.75);
      assert.ok(ink > 0.3 && ink < 1.1, `${label}: glint ${i} is ${ink.toFixed(2)} px off the ink edge at ${angle.toFixed(0)}°`);
      assert.ok(line > 0.6, `${label}: glint ${i} is ${line.toFixed(2)} px off the pressed line at ${angle.toFixed(0)}°`);
    }
  });
};
