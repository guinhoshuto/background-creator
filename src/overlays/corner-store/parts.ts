/**
 * Corner Store parts: what more than one piece of the pack uses. Everything returns SVG text, in px of
 * the piece's own box, origin at its top-left corner; angles in degrees.
 *
 * Two kinds of function. The first builds still art and is called once per measure, inside `keepArt`
 * (ink.ts), because it may create clip ids or dots. The second, named `...At`, takes that art and a
 * number of motion.ts, and is called every frame.
 *
 *   flatShadow(d)                       the pack's flat shadow of an outline, 9 px down and to the right
 *   outsideWindow(w, h, round, body)    `body` with the window cut out, so a shadow never shows through it
 *   samplePath, pathLength              points along a path's data, and its length in px
 *   runningLine, runningLineAt          the second blue that runs along a contour, in whole dashes
 *   seal, sealAt, cameraSeal            star seal: the star and its shadow turn, the icon stays upright
 *   sealIcons.heart/star/coin(r)        the coupon's icons, for a seal of radius r (`bolt` is in products.ts)
 *   light, lightAt                      a round or square light and its level, 0 off to 1 on
 *   panelLights(x, y), vents(x, y)      the fridge's three still lights and its grille
 *   barcode(..., seedValue)             bars from a fixed seed (BARCODE_SEED)
 *   tornEdge(count, width, depth)       zigzag path data, relative, for a torn or serrated edge
 *   slottedPaper, slottedPaperAt        paper that moves in and out of a slot whose shade stays still
 *   awning, awningAt                    striped awning: still roof, and a valance that sways per scallop
 *   ceilingArm(cx, y, top, end)         the arm that holds a monitor or a mirror
 * Checkerboards (`checker`, `wholeChecker`), ring slices and even-odd clips are in ink.ts; a product with
 * its shadow, by its base or its middle, is in products.ts.
 */
import {
  BLUE, BLUE_NEAR, CREAM, CREAM_DARK, EVEN_ODD, GREEN, ICE, RED, RED_DARK, YELLOW, YELLOW_DARK,
  boxPath, circle, circlePath, clamp, clip, clipEvenOdd, cylinderTone, fiveStarPath, group, halftone, heartPath, newId, outline, path,
  rand, roundRectPath, seed, smooth, starPath, tidy,
} from './ink';
import {LINE_PERIOD, lineOffset, swayAt, type Clock} from './motion';

// ---- the flat shadow and the window

/** How far the flat shadow falls, in px, right and down. */
export const SHADOW = 9;
export const flatShadow = (d: string, dx = SHADOW, dy = dx, extra = '') =>
  path(d, YELLOW_DARK, 'none', 0, `transform="translate(${dx} ${dy})" ${extra}`);

/**
 * `body` everywhere but in the window (0, 0, w, h), or in the circle of diameter w when `round`. Reaches 300 px
 * around. The circle is cut 2 px wider, under the frame's dark ring: on the ring's own edge a light thread shows through.
 */
export const outsideWindow = (w: number, h: number, round: boolean, body: string) =>
  clipEvenOdd(`${boxPath(-300, -300, w + 600, h + 600)}${round ? circlePath(w / 2, h / 2, w / 2 + 2) : boxPath(0, 0, w, h)}`, body);

// ---- the length of any outline

export type Point = readonly [x: number, y: number];
/** Straight steps a curve is cut into: under 0.05 px of error on a circle 1000 px wide. */
const CURVE_STEPS = 256;
const PARAMETERS: Record<string, number> = {M: 2, L: 2, H: 1, V: 1, Q: 4, C: 6, A: 7, Z: 0};

/** The arc's own points, from its two ends (SVG 1.1, F.6.5); radii too short for them grow. */
const arcPoints = ([x0, y0]: Point, [rx0, ry0, tilt, large, sweep, x1, y1]: readonly number[]): Point[] => {
  if (!rx0 || !ry0) return [[x1!, y1!]];
  const turn = (tilt! * Math.PI) / 180, cos = Math.cos(turn), sin = Math.sin(turn);
  const hx = (x0 - x1!) / 2, hy = (y0 - y1!) / 2, px = cos * hx + sin * hy, py = cos * hy - sin * hx;
  const grow = Math.max(1, Math.sqrt((px / rx0) ** 2 + (py / ry0) ** 2)), rx = Math.abs(rx0) * grow, ry = Math.abs(ry0) * grow;
  const spread = (rx * py) ** 2 + (ry * px) ** 2;
  if (spread === 0) return [];
  const k = Math.sqrt(Math.max(0, (rx * ry) ** 2 / spread - 1)) * (large === sweep ? -1 : 1);
  const ux = (k * rx * py) / ry, uy = (-k * ry * px) / rx;
  const cx = cos * ux - sin * uy + (x0 + x1!) / 2, cy = sin * ux + cos * uy + (y0 + y1!) / 2;
  const from = Math.atan2((py - uy) / ry, (px - ux) / rx);
  let span = Math.atan2((-py - uy) / ry, (-px - ux) / rx) - from;
  if (sweep && span < 0) span += 2 * Math.PI;
  if (!sweep && span > 0) span -= 2 * Math.PI;
  return Array.from({length: CURVE_STEPS}, (_, i) => {
    const angle = from + (span * (i + 1)) / CURVE_STEPS, ex = rx * Math.cos(angle), ey = ry * Math.sin(angle);
    return [cx + cos * ex - sin * ey, cy + sin * ex + cos * ey] as const;
  });
};

/** Points along path data, one list per subpath, a closed one ending where it began. Reads M L H V Q C A Z, absolute or relative. */
export const samplePath = (d: string): Point[][] => {
  const tokens = d.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?|[a-zA-Z]/g) ?? [];
  const lines: Point[][] = [];
  let at: Point = [0, 0], command = '', i = 0;
  while (i < tokens.length) {
    if (/^[a-zA-Z]$/.test(tokens[i]!)) command = tokens[i++]!;
    const kind = command.toUpperCase(), count = PARAMETERS[kind];
    if (count === undefined) throw new Error(`samplePath does not read "${command}": use M, L, H, V, Q, C, A or Z.`);
    if (kind === 'Z') {
      const line = lines.at(-1)!;
      line.push(line[0]!);
      at = line[0]!;
      command = '';
      continue;
    }
    const n = tokens.slice(i, i + count).map(Number);
    i += count;
    if (n.length < count || n.some(Number.isNaN)) throw new Error(`samplePath: "${command}" is short of numbers in "${d}".`);
    const relative = command !== kind, [ox, oy] = relative ? at : [0, 0];
    // An arc's first five numbers are its radii, tilt and flags; the others are x, y pairs.
    const v = n.map((value, k) => (kind === 'A' ? (k < 5 ? value : value + (k === 5 ? ox : oy)) : kind === 'V' || (kind !== 'H' && k % 2) ? value + oy : value + ox));
    if (kind === 'M') {
      at = [v[0]!, v[1]!];
      lines.push([at]);
      command = relative ? 'l' : 'L';
      continue;
    }
    // After a Z the next command starts a subpath where the last one began.
    let line = lines.at(-1);
    if (!line) throw new Error('samplePath: a path starts with M.');
    if (line.length > 1 && line.at(-1) === line[0]) lines.push(line = [at]);
    const [x0, y0] = at;
    if (kind === 'L') line.push([v[0]!, v[1]!]);
    else if (kind === 'H') line.push([v[0]!, y0]);
    else if (kind === 'V') line.push([x0, v[0]!]);
    else if (kind === 'A') line.push(...arcPoints(at, v));
    else {
      for (let s = 1; s <= CURVE_STEPS; s++) {
        const t = s / CURVE_STEPS, u = 1 - t;
        line.push(kind === 'Q'
          ? [u * u * x0 + 2 * u * t * v[0]! + t * t * v[2]!, u * u * y0 + 2 * u * t * v[1]! + t * t * v[3]!]
          : [u ** 3 * x0 + 3 * u * u * t * v[0]! + 3 * u * t * t * v[2]! + t ** 3 * v[4]!, u ** 3 * y0 + 3 * u * u * t * v[1]! + 3 * u * t * t * v[3]! + t ** 3 * v[5]!]);
      }
    }
    at = line.at(-1)!;
  }
  return lines;
};
/** Length in px of path data, all its subpaths together. */
export const pathLength = (d: string) => samplePath(d).reduce((sum, line) =>
  sum + line.reduce((length, [x, y], i) => (i ? length + Math.hypot(x - line[i - 1]![0], y - line[i - 1]![1]) : 0), 0), 0);

// ---- the line that runs along a contour

/** `length` is the contour's own, rounded to whole dashes, so the line shows no cut where the contour starts. */
export type RunningLine = {d: string; width: number; color: string; length: number};
/** The second blue for a closed contour already drawn `width` px wide in the first; one outline, no holes. */
export const runningLine = (d: string, width: number, color = BLUE_NEAR): RunningLine => {
  if (samplePath(d).length !== 1) throw new Error('A running line follows one closed outline: give each outline its own line.');
  return {d, width, color, length: Math.max(1, Math.round(pathLength(d) / LINE_PERIOD)) * LINE_PERIOD};
};
export const runningLineAt = ({d, width, color, length}: RunningLine, clock: Clock) =>
  `<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" stroke-linejoin="round" pathLength="${length}" `
  + `stroke-dasharray="${LINE_PERIOD / 2} ${LINE_PERIOD / 2}" stroke-dashoffset="${tidy(-lineOffset(clock))}"/>`;

// ---- seals

/** A star seal in layers: `star` and `shadow` turn about (x, y), `icon` keeps its `tilt`. */
export type Seal = {x: number; y: number; tilt: number; shadowOffset: readonly [number, number] | null; shadow: string; star: string; icon: string};
export type SealSpec = {
  x: number; y: number;
  /** To the outside of the contour, at the tips. */
  radius: number;
  fill?: string; icon?: string; tilt?: number; contour?: number; teeth?: number;
  /** null: no shadow. */
  shadow?: readonly [number, number] | null;
};
/** Radius of the valleys between the teeth, as a share of the seal's. */
const SEAL_VALLEY = 0.79;
export const seal = ({x, y, radius, fill = YELLOW, icon = '', tilt = -8, contour = 5, teeth = 16, shadow = [5, 5]}: SealSpec): Seal => {
  const d = starPath(teeth, radius - contour / 2, radius * SEAL_VALLEY);
  return {x, y, tilt, shadowOffset: shadow, shadow: shadow ? path(d, YELLOW_DARK, YELLOW_DARK, contour) : '', star: path(d, fill, BLUE, contour), icon};
};
/** The seal turned by `angle` degrees (sealAngle); 0 is its rest. */
export const sealAt = ({x, y, tilt, shadowOffset, shadow, star, icon}: Seal, angle: number) =>
  (shadowOffset ? group(x + shadowOffset[0], y + shadowOffset[1], tidy(tilt + angle), 1, shadow) : '')
  + group(x, y, tidy(tilt + angle), 1, star) + (icon ? group(x, y, tilt, 1, icon) : '');
/** The small seal on a camera's frame: twelve teeth and a red dot of radius `dot`. */
export const cameraSeal = (x: number, y: number, radius: number, dot: number) =>
  seal({x, y, radius, icon: circle(0, 0, dot, RED), tilt: 0, contour: 4, teeth: 12, shadow: [4, 4]});

/** Icons drawn for a seal of radius `r`. */
export const sealIcons = {
  heart: (r: number) => path(heartPath(r * 0.47), RED, BLUE, clamp(r * 0.1, 3, 6)),
  star: (r: number) => path(fiveStarPath(r * 0.53), CREAM, BLUE, clamp(r * 0.1, 3, 6)),
  coin: (r: number) => circle(0, 0, r * 0.47, YELLOW, outline(BLUE, clamp(r * 0.1, 3, 6))) + circle(0, 0, r * 0.27, 'none', outline(BLUE, clamp(r * 0.075, 2, 5))),
} as const;

// ---- lights

/** On and off colours of a light. */
export const LIGHT_COLORS = {red: [RED, '#5E1A2E'], yellow: [YELLOW, YELLOW_DARK], green: ['#6FE07E', GREEN]} as const;
/** `r` is the radius, or half the side of a square one, to the middle of the contour. */
export type Light = {x: number; y: number; r: number; color: keyof typeof LIGHT_COLORS; shape: 'round' | 'square'; contour: number};
export const light = (x: number, y: number, r: number, color: Light['color'], contour = 3, shape: Light['shape'] = 'round'): Light => ({x, y, r, color, shape, contour});
/** The light at `level` (blinkAt). A round one has a blue contour; a square one is a key, framed in its off colour. */
export const lightAt = ({x, y, r, color, shape, contour}: Light, level: number) => {
  const [on, off] = LIGHT_COLORS[color], opacity = `opacity="${tidy(level)}"`;
  if (shape === 'round') return circle(x, y, r, off, outline(BLUE, contour)) + circle(x, y, r - contour / 2, on, opacity);
  const d = boxPath(x - r, y - r, 2 * r, 2 * r);
  return path(d, 'none', off, contour) + `<path d="${d}" fill="${on}" ${opacity}/>`;
};
/** The three still lights of the fridge's panel, 16 px apart, the first at (x, y). */
export const panelLights = (x: number, y: number) =>
  [RED, YELLOW, GREEN].map((fill, i) => circle(x + i * 16, y, 4.5, fill)).join('');
/** The fridge's grille: strokes 9 px tall and 13 px apart, the first one's top at (x, y). */
export const vents = (x: number, y: number, count = 14) =>
  Array.from({length: count}, (_, i) => path(`M${x + i * 13} ${y}v9`, 'none', ICE, 4)).join('');

// ---- paper

/** The approved barcodes: the bars are the same in every file of the pack. */
export const BARCODE_SEED = {receipt: 4, coupon: 9} as const;
/** Bars in the box (x, y, w, h). Restarts the piece's random stream at `seedValue` and leaves it after the last bar. */
export const barcode = (x: number, y: number, w: number, h: number, color: string, seedValue: number) => {
  seed(seedValue);
  let d = '', at = 0;
  while (at < w - 6) {
    const bar = rand(1.5, 6);
    d += `M${(x + at).toFixed(1)} ${y}h${bar.toFixed(1)}v${h}h${(-bar).toFixed(1)}z`;
    at += bar + rand(2, 5);
  }
  return path(d, color);
};

/** `count` teeth over `width` px, `depth` px deep, from the current point; a negative width runs left, a negative depth up. */
export const tornEdge = (count: number, width: number, depth: number) => {
  const half = width / count / 2;
  return `l${half} ${depth}l${half} ${-depth}`.repeat(count);
};

export type SlottedPaperSpec = {
  /** The sheet's closed outline at rest. It goes on inside the slot by at least the farthest it comes out. */
  paper: string;
  /** The part of the outline that gets a contour: all but the edge inside the slot. */
  contour: string;
  contourWidth: number;
  /** The area where the slot lets the paper show; still. */
  slot: string;
  /** The same for the paper's flat shadow, when it starts elsewhere. */
  shadowSlot?: string;
  shadow: readonly [dx: number, dy: number];
  /** Printed on the sheet, and moves with it: dots, rules, bars. */
  print: string;
  /** The slot's shade on the sheet, drawn where it falls at rest: it stays there while the paper runs under it. */
  shade: string;
};
export type SlottedPaper = SlottedPaperSpec & {slotId: string; shadowSlotId: string; paperId: string};
export const slottedPaper = (spec: SlottedPaperSpec): SlottedPaper => ({...spec, slotId: newId(), shadowSlotId: newId(), paperId: newId()});
/**
 * The paper `y` px below its rest (nudgeAt; negative when the slot points up). `under` is the flat sheet
 * and its shadow, `over` everything printed; draw the slot's lip after them. `running` is per-frame
 * drawing that moves along with the sheet.
 */
export const slottedPaperAt = (art: SlottedPaper, y: number, running = '') => {
  const move = `translate(0 ${tidy(y)})`, back = `translate(0 ${tidy(-y)})`;
  const clipPath = (id: string, d: string) => `<clipPath id="${id}"><path d="${d}"/></clipPath>`;
  const [dx, dy] = art.shadow;
  return {
    under: clipPath(art.slotId, art.slot) + clipPath(art.shadowSlotId, art.shadowSlot ?? art.slot) + clipPath(art.paperId, art.paper)
      + `<g clip-path="url(#${art.shadowSlotId})"><g transform="${move}">${flatShadow(art.paper, dx, dy)}</g></g>`
      + `<g clip-path="url(#${art.slotId})"><g transform="${move}">${path(art.paper, CREAM)}</g></g>`,
    over: `<g clip-path="url(#${art.slotId})"><g transform="${move}"><g clip-path="url(#${art.paperId})">${art.print}${running}`
      + `<g transform="${back}">${art.shade}</g></g>${path(art.contour, 'none', BLUE, art.contourWidth)}</g></g>`,
  };
};

// ---- the awning

export type AwningSpec = {
  x0: number; x1: number;
  /** Where the roof starts, the hinge between roof and valance, and the valance's lowest point, contour left out. */
  top: number; hinge: number; bottom: number;
  scallops: number;
  contour?: number;
  /** How far the roof's two ends lean inwards at the top, in px. */
  lean?: number;
  /** Width of the bar over the hinge. */
  bar?: number;
  /** Draws the roof's top edge: off when the ceiling, or the edge of the file, cuts it. */
  closed?: boolean;
};
/** `roof` is still; `scallops` hang from the hinge, one drawing each; `hingeLine` goes over them. */
export type Awning = {hinge: number; bottom: number; roof: string; scallops: string[]; hingeLine: string};
/** Rest of an awning that may come 32 px into the window: 29.5 px to the hem, and 32 with a 5 px contour. */
export const AWNING_REST = 29.5;
export const awning = ({x0, x1, top, hinge, bottom, scallops: count, contour = 5, lean = (hinge - top) * 0.4, bar = contour * 1.3, closed = true}: AwningSpec): Awning => {
  const w = (x1 - x0) / count, round = Math.min(w * 0.42, (bottom - hinge) * 0.5);
  let roof = '';
  const scallops: string[] = [];
  for (let i = 0; i < count; i++) {
    const x = x0 + i * w, cream = i % 2 === 1, fill = cream ? CREAM : RED;
    const left = lean * (1 - (2 * i) / count), right = lean * (1 - (2 * (i + 1)) / count);
    const d = `M${x} ${hinge}h${w}V${bottom - round}a${w / 2} ${round} 0 0 1 ${-w} 0z`;
    roof += path(`M${x + left} ${top}L${x} ${hinge}h${w}L${x + w + right} ${top}z`, cream ? CREAM_DARK : RED_DARK, BLUE, contour * 0.8);
    scallops.push(path(d, fill)
      + clip(d, halftone(fill, (_, y) => 0.95 * (1 - smooth(hinge - 4, hinge + (bottom - hinge) * 0.62, y)), x, hinge, w, bottom - hinge))
      + path(d, 'none', BLUE, contour));
  }
  if (closed) roof += path(`M${x0 + lean} ${top}H${x1 - lean}`, 'none', BLUE, contour);
  return {hinge, bottom, roof, scallops, hingeLine: path(`M${x0} ${hinge}H${x1}`, 'none', BLUE, bar)};
};
/** The valance at a frame, drawn after the roof: each scallop is sheared and shortened from the hinge, which never moves. */
export const awningAt = ({hinge, bottom, scallops, hingeLine}: Awning, clock: Clock) =>
  scallops.map((svg, i) => {
    const {shift, height} = swayAt(clock, i), shear = shift / (bottom - hinge);
    return `<g transform="matrix(1 0 ${shear.toFixed(6)} ${height.toFixed(6)} ${tidy(-shear * hinge)} ${tidy(hinge * (1 - height))})">${svg}</g>`;
  }).join('') + hingeLine;

// ---- the arm

/** An arm 34 px wide over (cx, y), y being the top edge of what it holds. `ceiling`: it starts at `top`, cut by the screen; `flange`: a red plate at `top` holds it. */
export const ceilingArm = (cx: number, y: number, top: number, end: 'ceiling' | 'flange') => {
  if (end === 'ceiling') {
    const d = boxPath(cx - 17, top, 34, y - top);
    return path(d, ICE, BLUE, 5) + clip(d, halftone(ICE, cylinderTone(cx, 17), cx - 17, top, 34, y - top)) + path(roundRectPath(cx - 53, y - 13, 106, 18, 8), CREAM, BLUE, 5);
  }
  const plate = roundRectPath(cx - 66, top, 132, 11, 5), screw = (x: number) => circle(x, top + 5.5, 1.8, CREAM);
  return flatShadow(plate, 5) + path(boxPath(cx - 17, top + 9, 34, y - top - 9), ICE, BLUE, 5)
    + path(roundRectPath(cx - 53, y - 9, 106, 14, 6), CREAM, BLUE, 4) + path(plate, RED, BLUE, 4) + screw(cx - 52) + screw(cx + 52);
};

/** Fill rule for an outline followed by its hole, drawn as one path. */
export const holed = (outer: string, hole: string, fill: string) => path(outer + hole, fill, 'none', 0, EVEN_ODD);
