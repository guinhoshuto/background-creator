// The drawing kit the Pen Pal Post boxes share (frame, letter, parcel tag): the palette, the strokes, the
// stamps' small marks and the live grain, all taken from the crowd's own source, so a colour has one home.
import {C, STAMPS, at, defs, line, num, path, perforated, type Gradient, type StampName} from '../../backgrounds/pen-pal/stamps';

export {C, SHADES, at, ell, line, liveGrain, num, path} from '../../backgrounds/pen-pal/stamps';

export type Box = {x: number; y: number; width: number; height: number};

export const boxPath = ({x, y, width, height}: Box) => `M${x} ${y}h${width}v${height}h${-width}z`;

/** The perforated edge of a stamp around a box; `gap` is the paper left between two holes. */
export const perforatedBox = ({x, y, width, height}: Box, radius: number, gap: number) =>
  perforated(width, height, radius, gap).replace('M0 0', `M${x} ${y}`);

/** The middle of each mark, in its own units: they sit on one line whatever their height. */
const MARK_MIDDLE: Partial<Record<StampName, number>> = {light: 3.5, yarn: 9, cactus: 6.5, bloom: 7, radio: 9, comet: 7.5};
const MARK_SCALE = 0.7, MARK_INK = 6;
/** A stamp's small mark, starting at `x` and centred on the line `y`. */
export const stampMark = (name: StampName, x: number, y: number) =>
  at(x, num(y - (MARK_MIDDLE[name] ?? 0) * MARK_SCALE), 0, MARK_SCALE, line(STAMPS[name].mark, MARK_INK, C.ink));

/** The wavy line of a cancellation: `count` bows of alternating sides over `width`. */
export const wavePath = (x: number, y: number, width: number, bow: number, count: number) => {
  const step = num(width / count);
  let d = `M${x} ${y}`;
  for (let i = 0; i < count; i++) d += `q${num(step / 2)} ${i % 2 ? bow : -bow} ${step} 0`;
  return d;
};

/** Only the gradient and the filter one live grain needs, picked out of the stamps' own <defs>. */
export const grainDefs = (gradient: Gradient, shade: string) => {
  const pick = (tag: string, id: string) => {
    const found = new RegExp(`<${tag} id="${id}"[\\s\\S]*?</${tag}>`).exec(defs);
    if (!found) throw new Error(`The stamps have no ${tag} "${id}".`);
    return found[0];
  };
  return `<defs>${pick('linearGradient', gradient)}${pick('filter', `grain-${shade.slice(1)}`)}</defs>`;
};

/** Everything but the hole, over the whole canvas: what a shadow or an outline is clipped to, so a window stays empty. */
export const outsideOf = (id: string, canvas: {width: number; height: number}, hole: string, body: string) =>
  `<clipPath id="${id}"><path clip-rule="evenodd" d="${boxPath({x: 0, y: 0, ...canvas})}${hole}"/></clipPath><g clip-path="url(#${id})">${body}</g>`;

/** A shape with a hole in it. */
export const hollow = (outline: string, hole: string, fill: string) => path(`${outline}${hole}`, fill, 'none', 0, 'fill-rule="evenodd"');
