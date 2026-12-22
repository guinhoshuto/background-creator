// The eight stamps of the Pen Pal Post kit, drawn as SVG markup: a port of the approved drawing (review
// PP-01, 2026-12-21). An original study of ours, drawn in code. Every coordinate, colour and stroke at
// rest is the approved one: tests/pen-pal-crowd.test.ts compares the markup at REST with its hash.
// What moves comes in through a Pose (gestures.ts); a grained part never changes its path, only the
// group around it, so its grain can be a plate that travels with the part (plates.ts).
import {REST, type Pose} from './pose';

export const C: Record<string, string> = {bg: '#0E3F40', bgDark: '#092C2E', coral: '#F2674A', gold: '#F6AE2D', sky: '#6EC1E4', mint: '#BFE8D0', paper: '#FBF7EE', ink: '#123B52', sea: '#2E86B5', leaf: '#4FA98C', night: '#1B4E8C', blush: '#FA9A7C', brick: '#C9432F'};
const W = 7; // ink weight at 600 px wide (1.2% of the width, measured on the reference)

/** Three decimals are under a thousandth of a pixel here, and -0 never reaches the markup. */
export const num = (value: number) => Number(value.toFixed(3)) + 0;
export const path = (d: string, fill = 'none', stroke = 'none', w = 0, o = '') => `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${w}" stroke-linejoin="round" stroke-linecap="round" ${o}/>`;
export const line = (d: string, w = W, c = C.ink!) => path(d, 'none', c, w);
export const ell = (cx: number, cy: number, rx: number, ry = rx) => `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0z`;
export const at = (x: number, y: number, rot: number, s: number, body: string) => `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})">${body}</g>`;
// The three moves of a gesture; each returns the body untouched at rest, so the markup is the approved one.
export const turn = (deg: number, cx: number, cy: number, body: string) => (deg === 0 ? body : `<g transform="rotate(${num(deg)} ${cx} ${cy})">${body}</g>`);
const grow = (s: number, cx: number, cy: number, body: string) => (s === 1 ? body : `<g transform="translate(${cx} ${cy}) scale(${num(s)}) translate(${-cx} ${-cy})">${body}</g>`);
export const shift = (dx: number, body: string) => (dx === 0 ? body : `<g transform="translate(${num(dx)} 0)">${body}</g>`);
/** Moves every point of a path whose coordinates are all absolute pairs (M, L, C, Q). */
export const warp = (d: string, move: (x: number, y: number) => readonly [number, number]) =>
  d.replace(/(-?[\d.]+) (-?[\d.]+)/g, (_, x: string, y: string) => move(Number(x), Number(y)).map(num).join(' '));

export type Gradient = 'gd' | 'gv' | 'gh';
/** Draws the grain of one part: the live filter, or its baked plate. */
export type Grain = (d: string, shade: string, gradient: Gradient) => string;
type PartOptions = {g?: Gradient | 0; w?: number; stroke?: string};
type Part = (d: string, tone: string, options?: PartOptions) => string;

const grainId = (c: string) => `grain-${c.slice(1)}`;
const grainFilter = (c: string) => `<filter id="${grainId(c)}" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1.5 0 0 0 -.25" result="a"/><feComposite in="SourceAlpha" in2="a" operator="arithmetic" k2="1" k3="1" k4="-1"/><feComponentTransfer result="m"><feFuncA type="linear" slope="18"/></feComponentTransfer><feFlood flood-color="${c}"/><feComposite operator="in" in2="m"/></filter>`;
export const SHADES: Record<string, string> = {bg: '#092C2E', coral: '#C9432F', gold: '#E08414', sky: '#3E9BC6', mint: '#8FD0BE', paper: '#E9CFA6', sea: '#1D5F8A', leaf: '#23786A', night: '#123663', blush: '#E8704F'};
/** The gradients every grain fades with, and one filter per darker tone. */
export const defs = `<linearGradient id="gv" x2="0" y2="1"><stop offset=".25" stop-opacity="0"/><stop offset="1" stop-opacity=".85"/></linearGradient><linearGradient id="gh"><stop offset=".35" stop-opacity="0"/><stop offset="1" stop-opacity=".95"/></linearGradient><linearGradient id="gd" x2="1" y2="1"><stop offset=".4" stop-opacity="0"/><stop offset=".95" stop-opacity=".95"/></linearGradient>${Object.values(SHADES).map(grainFilter).join('')}`;

// A drawn part: flat fill, optional grain in a darker tone of the same fill, ink outline on top.
export const liveGrain: Grain = (d, shade, g) => path(d, `url(#${g})`, 'none', 0, `filter="url(#${grainId(shade)})"`);
export const part = (grain: Grain | null): Part => (d, tone, {g = 'gd', w = W, stroke = C.ink!} = {}) =>
  path(d, C[tone] ?? tone) + (grain && SHADES[tone] && g ? grain(d, SHADES[tone]!, g) : '') + (w ? path(d, 'none', stroke, w) : '');

export const perforated = (w: number, h: number, r: number, gap: number) => {
  const side = (len: number, dx: number, dy: number) => {
    const n = Math.floor((len - gap) / (r * 2 + gap)), pad = (len - n * (r * 2 + gap) + gap) / 2;
    let d = `l${dx * pad} ${dy * pad}`;
    for (let i = 0; i < n; i++) d += `a${r} ${r} 0 0 0 ${dx * r * 2} ${dy * r * 2}` + (i < n - 1 ? `l${dx * gap} ${dy * gap}` : '');
    return d + `l${dx * pad} ${dy * pad}`;
  };
  return 'M0 0' + side(w, 1, 0) + side(h, 0, 1) + side(-0 + w, -1, 0) + side(h, 0, -1) + 'z';
};

const waves = (y: number, step: number, amp: number, w: number, h: number) => { let d = `M${-step} ${y}`; for (let x = -step; x < w + step; x += step) d += `q${step / 2} ${amp} ${step} 0`; return d + `V${h + 20}H${-step}z`; };

const lighthouse = (P: Part, pose: Pose) => {
  const xl = (y: number) => 121 - (y - 150) * 0.1, xr = (y: number) => 183 + (y - 150) * 0.1;
  const band = (a: number, b: number, s = 11) => `M${xl(a)} ${a}Q152 ${a + s} ${xr(a)} ${a}L${xr(b)} ${b}Q152 ${b + s} ${xl(b)} ${b}z`;
  const cloud = (x: number, y: number, s: number) => at(x, y, 0, s, P('M-46 18C-64 18 -64 -8 -42 -8C-40 -32 -6 -36 0 -16C14 -28 38 -18 34 0C54 0 54 18 38 18z', 'paper', {g: 'gv', w: W / s}));
  // Each wedge closes on its own axis: the lamp turns, so both beams narrow as they swing past the viewer.
  const r = (axis: number, edge: number) => num(axis + (edge - axis) * pose.beamRight), l = (axis: number, edge: number) => num(axis + (edge - axis) * pose.beamLeft);
  const [rt, rb, lt, lb] = [r(102, 44), r(102, 160), l(117, 62), l(117, 172)];
  return P('M0 0H308V448H0z', 'sky', {g: 'gv', w: 0})
    + path(`M152 112L308 ${rt}V${rb}z`, C.gold!) + path(`M152 112L0 ${lt}V${lb}z`, C.gold!) + line(`M190 ${r(109.6, 95)}L308 ${rt}M192 ${r(109.4, 124)}L308 ${rb}M114 ${l(113.2, 100)}L0 ${lt}M112 ${l(113.3, 124)}L0 ${lb}`)
    + cloud(34, 236, .92) + cloud(266, 224, .66)
    + P('M243 292V240h18v62z', 'coral', {g: 0}) + P('M196 300h72v62h-72z', 'paper') + P('M184 306L231 262L281 306z', 'coral') + P('M222 322h22v20h-22z', 'gold', {g: 0, w: 5})
    + P(`M${xl(150)} 150L${xl(362)} 362Q152 374 ${xr(362)} 362L${xr(150)} 150z`, 'paper', {g: 'gh'})
    + [[172, 208], [246, 284], [322, 344]].slice(0, 2).map(([a, b]) => P(band(a, b), 'coral', {g: 'gh'})).join('')
    + P('M145 244v-12a8 8 0 0 1 16 0v12z', 'ink', {g: 0, w: 4})
    + P('M134 368v-42a18 18 0 0 1 36 0v43z', 'gold', {g: 0}) + line('M160 338v2', 7)
    + P('M127 92h50v50h-50z', 'gold', {g: 0}) + line('M144 92v48M161 92v48', 5)
    + P('M116 95C119 70 136 57 152 52C168 57 185 70 188 95z', 'coral', {g: 'gh'}) + line('M152 54C143 66 139 80 138 92', 5) + P(ell(152, 42, 8), 'gold', {g: 0})
    + line('M108 118h88', 6) + line('M110 118v24M194 118v24', 5)
    + P('M101 141Q152 147 203 141L193 160Q152 168 111 160z', 'paper', {g: 'gh'})
    + P('M30 420C34 392 40 384 52 372L262 370C276 384 282 396 288 420z', 'paper', {g: 'gv'}) + line('M74 388l-7 18M112 392l6 16M206 388l-6 16M242 390l8 14', 5)
    + P('M36 386C32 366 58 356 84 360C120 352 200 354 226 359C256 354 288 368 278 388C264 398 254 380 240 384C226 396 212 382 196 384C182 398 164 384 146 385C130 398 114 382 98 386C84 398 70 382 58 386C50 394 40 394 36 386z', 'leaf', {g: 'gh'})
    + shift(pose.seaBack, P(waves(406, 44, 22, 308, 448), 'sea', {g: 0})) + shift(pose.seaFront, P(waves(430, 44, 20, 330, 448).replace('M-44', 'M-66'), 'ink', {g: 0})) + shift(pose.crest, line('M24 420q10 6 20 0M210 419q10 6 20 0', 5, C.paper!));
};

const fruit = (P: Part, pose: Pose) => {
  const star = (cx: number, cy: number, a: number, b: number, rot: number, sy: number) => { let d = ''; for (let i = 0; i < 10; i++) { const q = i % 2 ? b : a, t = rot + i * Math.PI / 5; d += (i ? 'L' : 'M') + (cx + Math.cos(t) * q).toFixed(1) + ' ' + (cy + Math.sin(t) * q * sy).toFixed(1); } return d + 'z'; };
  const cx = 0, cy = 0, sy = .74, rot = -Math.PI / 2;
  const big = (body: string) => at(-8, -18, 0, 1.12, body);
  const ray = Array.from({length: 5}, (_, i) => { const t = rot + (i + .5) * Math.PI * 2 / 5; return `M${(Math.cos(t) * 40).toFixed(1)} ${(Math.sin(t) * 40 * sy).toFixed(1)}L${(Math.cos(t) * 63).toFixed(1)} ${(Math.sin(t) * 63 * sy).toFixed(1)}`; }).join('');
  const seeds = Array.from({length: 5}, (_, i) => { const t = rot + i * Math.PI * 2 / 5; return at(Math.cos(t) * 26, Math.sin(t) * 26 * sy, t * 180 / Math.PI + 90, .72, path('M0 -9C6 -2 6 6 0 7C-6 6 -6 -2 0 -9z', C.ink!)); }).join('');
  return P('M0 0H468V308H0z', 'mint', {g: 'gv', w: 0})
    + big(P('M176 92C172 74 176 58 190 44L204 52C194 64 192 78 194 94z', 'leaf', {g: 0})
    + P('M182 96C214 72 276 86 280 152C283 216 238 250 184 250C128 250 86 212 90 150C94 88 152 74 182 96z', 'coral')
    + line('M183 98C158 116 148 146 150 178M187 98C206 112 214 128 217 148M181 98C146 102 122 122 116 146', 5) + line('M108 176C112 194 120 206 132 216', 9, C.paper!)
    + turn(pose.leafLeft, 182, 88, P('M182 88C160 46 116 32 74 50C90 88 136 104 182 88z', 'leaf', {g: 'gh'}) + line('M170 82C146 68 122 60 98 58M138 66l-4 -16M124 61l-10 14', 5))
    + turn(pose.leafRight, 192, 86, P('M192 86C208 42 254 26 298 42C284 82 238 102 192 86z', 'leaf', {g: 'gh'}) + line('M206 80C228 64 250 54 274 50M238 60l2 -15M250 56l12 12', 5))
    + at(300, 178, -9, 1, P('M-92 0C-94 58 -50 96 2 96C54 96 94 58 92 0z', 'coral') + line('M-74 38C-64 60 -48 72 -30 80', 9, C.paper!)
      + P(ell(0, 0, 92, 68), 'coral', {g: 0}) + P(ell(0, 0, 78, 57), 'paper', {g: 0, w: 5}) + P(ell(0, 0, 68, 49), 'gold', {g: 'gd', w: 5})
      + line(ray, 5) + P(star(cx, cy, 54, 30, rot, sy), 'paper', {g: 0, w: 5}) + seeds))
    + ([[396, 62, 14, pose.dropNear], [434, 92, -8, pose.dropFar]] as const).map(([x, y, r, dy], i) => at(x, num(y + dy), r, i ? .62 : .9, P('M0 -20C12 -4 15 4 15 10A15 15 0 0 1 -15 10C-15 4 -12 -4 0 -20z', 'gold', {g: 0, w: i ? 11 : 8}))).join('');
};

const ball = (P: Part, x: number, y: number, r: number, tone: string, tone2: string, rot = 0, lines = 1) => {
  const arc = (ry: number, s: number) => `M${-r} 0A${r} ${Math.abs(ry)} 0 0 ${s} ${r} 0`;
  const lens = (a: number, b: number, tone: string, n: number, ang: number) => { // band of yarn between two half ellipses, a and b in -1..1 of the radius
    const e = (k: number, back: boolean) => `A${r} ${Math.max(.01, Math.abs(k) * r)} 0 0 ${(k < 0) !== back ? 1 : 0} ${back ? -r : r} 0`;
    let s = P(`M${-r} 0${e(a, false)}${e(b, true)}z`, tone, {g: 0});
    for (let i = 1; i < n; i++) { const k = a + (b - a) * i / n; s += line(`M${-r} 0${e(k, false)}`, lines ? 5 : 3.5); }
    return at(0, 0, ang, 1, s);
  };
  return at(x, y, rot, 1, P(ell(0, 0, r), tone) + (lines ? [-.78, -.56, -.34, .34, .56, .78].map((k) => at(0, 0, -38, 1, line(arc(k * r, k < 0 ? 1 : 0), 5))).join('') + lens(-.12, .62, tone2, 4, 62) + lens(-.34, .22, tone, 3, 8) : lens(-.4, .4, tone2, 3, -30)) + path(ell(0, 0, r), 'none', C.ink!, W));
};

const yarn = (P: Part, pose: Pose) => {
  const rolled = (r: number) => pose.roll * r * Math.PI / 180; // a ball that turns also travels
  const needle = (x1: number, y1: number, x2: number, y2: number, tone: string) => line(`M${x1} ${y1}L${x2} ${y2}`, 21) + line(`M${x1} ${y1}L${x2} ${y2}`, 8, C.paper!) + P(ell(x2, y2, 14), tone, {g: 0});
  const stitch = (x: number, y: number, s = 1) => `M${x - 9 * s} ${y - 7 * s}L${x} ${y + 4 * s}L${x + 9 * s} ${y - 7 * s}`;
  return P('M0 0H468V308H0z', 'gold', {g: 'gv', w: 0})
    + turn(pose.needleLeft, 270, 186, needle(270, 186, 128, 40, 'sky')) + turn(pose.needleRight, 194, 186, needle(194, 186, 336, 36, 'sky'))
    + P('M-20 250C40 196 120 204 180 236C250 200 380 190 490 236V330H-20z', 'mint', {g: 'gv'})
    + ball(P, num(62 + rolled(29)), 196, 29, 'sky', 'paper', num(pose.roll), 0) + ball(P, num(412 - rolled(24)), 186, 24, 'paper', 'sky', num(40 - pose.roll), 0)
    + ball(P, 232, 146, 98, 'coral', '#FA9A7C')
    + P('M202 262V204C202 164 262 164 262 204V262z', 'paper', {g: 0}) + P('M212 262V206C212 178 252 178 252 206V262z', 'sky', {g: 'gh', w: 5}) + line('M242 226v3', 8)
    + P(ell(284, 142, 23), 'paper', {g: 0}) + P(ell(284, 142, 13), 'gold', {g: 0, w: 5}) + line('M284 129v26M271 142h26', 4)
    + P('M-20 268C60 226 150 238 232 244C320 236 400 228 490 262V330H-20z', 'leaf', {g: 'gv'})
    + line([[40, 270], [84, 262], [62, 290], [106, 284], [130, 262], [152, 288], [330, 288], [362, 262], [400, 268], [436, 276]].map(([x, y]) => stitch(x!, y!)).join(''), 5);
};
const cactus = (P: Part, pose: Pose) => P('M0 0H308V448H0z', 'coral', {g: 'gv', w: 0})
  + grow(pose.sun, 206, 126, P(ell(206, 126, 60), 'gold'))
  + P('M-20 352V292H36L48 268H92L104 292V360z', 'brick', {g: 0}) + P('M232 360V304H262L272 286H330V360z', 'brick', {g: 0}) + line('M-4 314H50M286 308H320', 5)
  + P('M124 292H98C66 292 54 272 54 246V216A19 19 0 0 1 92 216V240C92 249 96 253 104 253H124z', 'leaf', {g: 0})
  + P('M184 258H204C213 258 217 254 217 244V198A19 19 0 0 1 255 198V250C255 280 238 297 212 297H184z', 'leaf', {g: 'gh'})
  + P('M118 390V152A36 36 0 0 1 190 152V390z', 'leaf', {g: 'gh'})
  + line('M142 134V214M166 134V214M142 262V300M166 262V300M73 218V246M236 200V248', 5)
  + P(ell(154, 238, 18), 'paper', {g: 0}) + P(ell(154, 238, 9), 'gold', {g: 0, w: 4})
  + P('M130 384V338C130 306 178 306 178 338V384z', 'paper', {g: 0}) + P('M139 384V340C139 319 169 319 169 340V384z', 'gold', {g: 0, w: 5}) + line('M161 354v3', 7)
  + [-60, -20, 20, 60].map((a) => at(154, 120, num(a * pose.petals), 1, P('M0 0C-14 -12 -12 -32 0 -36C12 -32 14 -12 0 0z', 'blush', {g: 0, w: 6}))).join('')
  + P('M-20 380C40 350 110 366 160 376C220 386 270 366 330 356V470H-20z', 'paper', {g: 'gv'}) + line('M28 396q24 -10 48 0M196 410q26 10 54 -2M96 424q20 -8 40 0', 5);

export const pine = (P: Part, x: number, y: number, s: number) => at(x, y, 0, s, P('M-5 0V14H5V0z', 'brick', {g: 0, w: W / s}) + P('M0 -62L20 -28H12L27 2H-27L-12 -28H-20z', 'leaf', {g: 'gh', w: W / s}));
/** The pennant between its pole and its tip; at rest the curves are the approved straight edges. */
const pennant = (bow: number, tip: number) => (bow === 0 && tip === 0 ? 'M228 10L256 19L228 29z'
  : `M228 10Q242 ${num(14.5 + tip / 2 + bow)} 256 ${num(19 + tip)}Q242 ${num(24 + tip / 2 + bow)} 228 29z`);
/** Three puffs, two rounds a cycle: each grows from nothing and shrinks to nothing, so its restart never shows. */
const puffs = (P: Part, cycle: number) => [0, 1, 2].map((i) => {
  const life = (cycle * 2 + i / 3) % 1, r = 12 * Math.sin(Math.PI * life);
  return r < 0.2 ? '' : P(ell(num(190 + 14 * life), num(184 - 44 * life), num(r)), 'paper', {g: 0, w: num(5 * Math.min(1, r / 5))});
}).join('');
const peak = (P: Part, pose: Pose) => P('M0 0H468V308H0z', 'sky', {g: 'gv', w: 0})
  + P(ell(92, 96, 34), 'gold')
  + P('M270 280L372 118Q380 108 388 118L510 280z', 'night', {g: 'gh'}) + P('M345 161L372 118Q380 108 388 118L420 161L403 152L389 172L372 154z', 'paper', {g: 0})
  + line('M228 44V10') + P(pennant(pose.flagBow, pose.flagTip), 'coral', {g: 0, w: 6})
  + P('M58 280L216 54Q228 40 240 54L406 280z', 'sea', {g: 'gh'}) + P('M163 130L216 54Q228 40 240 54L296 130L272 116L252 144L230 118L207 148L188 118z', 'paper', {g: 'gh'})
  + line('M228 142L252 190L238 222M178 178L160 214', 5)
  + P('M-20 262C70 220 150 244 232 246C322 246 400 224 490 252V330H-20z', 'leaf', {g: 'gv'})
  + pine(P, 38, 252, .9) + pine(P, 352, 250, .95) + pine(P, 390, 262, 1.15) + pine(P, 432, 256, .85)
  + (pose.smoke === null ? '' : puffs(P, pose.smoke)) + P('M182 222V188h15v36z', 'coral', {g: 0, w: 6}) + P('M118 270V228H200V270z', 'coral', {g: 'gh'}) + P('M104 234L159 188L214 234z', 'paper', {g: 0}) + P('M130 271V246h20v25z', 'ink', {g: 0, w: 4}) + P('M166 242h20v16h-20z', 'gold', {g: 0, w: 5})
  + line('M140 278C150 290 190 286 216 296', 5, C.paper!);

const radio = (P: Part, pose: Pose) => P('M0 0H468V308H0z', 'coral', {g: 'gv', w: 0})
  + P('M-20 250C90 236 370 236 490 250V330H-20z', 'mint', {g: 'gv'})
  + turn(pose.rock, 234, 268, line('M322 92L374 40', 17) + line('M322 92L374 40', 5, C.paper!) + P(ell(377, 37, 10), 'gold', {g: 0})
  + line('M150 92V72C150 56 160 50 174 50H262C276 50 286 56 286 72V92', 21) + line('M150 92V72C150 56 160 50 174 50H262C276 50 286 56 286 72V92', 8, C.paper!)
  + P('M122 250h34v18h-34zM312 250h34v18h-34z', 'ink', {g: 0})
  + P('M122 86H346A28 28 0 0 1 374 114V228A28 28 0 0 1 346 256H122A28 28 0 0 1 94 228V114A28 28 0 0 1 122 86z', 'sky')
  + P(ell(178, 171, 60), 'paper') + grow(pose.speaker, 178, 171, P(ell(178, 171, 42), 'gold') + P(ell(178, 171, 15), 'coral', {g: 0}) + line('M178 137v8M178 197v8M144 171h8M204 171h8M154 147l6 6M196 189l6 6M202 147l-6 6M160 189l-6 6', 6))
  + P('M260 112H346V152H260z', 'paper', {g: 0}) + line('M274 124v8M288 124v14M302 124v8M316 124v14M330 124v8', 5) + shift(pose.dial, line('M308 114V150', 6, C.coral!))
  + P(ell(282, 198, 21), 'gold') + P(ell(334, 198, 21), 'gold') + line('M282 198V184M334 198L344 188', 6)
  + line('M118 112h16', 8, C.paper!));

const bloom = (P: Part, pose: Pose) => { const cx = 154, cy = 172;
  return P('M0 0H308V448H0z', 'sky', {g: 'gv', w: 0})
    + line('M154 240C146 300 164 350 154 440', 26) + line('M154 240C146 300 164 350 154 440', 12, C.leaf!)
    + P('M150 378C120 326 62 318 34 340C58 386 112 398 150 378z', 'leaf', {g: 'gh'}) + line('M138 370C110 352 84 346 58 346', 5)
    + P('M160 346C186 298 246 288 276 310C252 356 200 370 160 346z', 'leaf', {g: 'gh'}) + line('M174 340C204 322 228 316 252 316', 5)
    + turn(pose.head, cx, cy, Array.from({length: 8}, (_, i) => at(cx, cy, num(i * 45 + 22.5 + pose.backPetals), 1, P('M0 -20C-30 -54 -28 -108 0 -120C28 -108 30 -54 0 -20z', 'blush', {g: 0}))).join('')
    + Array.from({length: 8}, (_, i) => at(cx, cy, i * 45, 1, P('M0 -14C-40 -46 -36 -92 0 -104C36 -92 40 -46 0 -14z', 'coral', {g: 'gv'}) + line('M0 -48V-74', 5))).join('')
    + P(ell(cx, cy, 36), 'gold') + [[0, 0], [14, 0], [-14, 0], [7, 12], [-7, 12], [7, -12], [-7, -12]].map(([x, y]) => path(ell(cx + x!, cy + y!, 3.6), C.ink!)).join(''))
    + P('M-20 420C60 396 220 400 330 418V470H-20z', 'mint', {g: 0}) + line('M52 428v-14M66 430l6 -12M236 428v-14M222 430l-6 -12', 5);
};

const comet = (P: Part, pose: Pose) => {
  // The wave runs from the star to the tip of the tail, still at the star.
  const tail = (d: string) => (pose.tail === null ? d : warp(d, (x, y) => [x, y + 16 * Math.max(0, (352 - x) / 294) * Math.sin(pose.tail! + x / 60)]));
  const star = (cx: number, cy: number, a: number, b: number, rot: number) => { let d = ''; for (let i = 0; i < 10; i++) { const q = i % 2 ? b : a, t = rot + i * Math.PI / 5; d += (i ? 'L' : 'M') + (cx + Math.cos(t) * q).toFixed(1) + ' ' + (cy + Math.sin(t) * q).toFixed(1); } return d + 'z'; };
  const spark = (x: number, y: number, s: number, i: 0 | 1 | 2) => at(x, y, 0, num(s * pose.sparks[i]), path('M0 -12Q2 -2 12 0Q2 2 0 12Q-2 2 -12 0Q-2 -2 0 -12z', C.paper!));
  return P('M0 0H468V308H0z', 'night', {g: 'gv', w: 0})
    + P(tail('M352 70C290 20 170 14 58 58C110 56 128 62 146 74C120 78 104 86 88 102C180 84 270 92 340 118z'), 'sky', {g: 0}) + P(tail('M352 82C300 52 230 44 164 52C190 58 204 66 214 76C250 80 300 90 342 106z'), 'paper', {g: 0, w: 5})
    + turn(pose.star, 366, 92, P(star(366, 92, 48, 23, -1.2), 'gold')) + spark(60, 146, 1, 0) + spark(420, 176, 1.1, 1) + spark(300, 168, .8, 2) + [[30, 196], [96, 178], [340, 214], [448, 128], [262, 140]].map(([x, y]) => path(ell(x!, y!, 4), C.paper!)).join('')
    + P('M-20 262C60 214 330 208 490 262V330H-20z', 'leaf', {g: 'gv'})
    + line('M196 176L262 118', 38) + line('M196 176L262 118', 24, C.gold!) + line('M247 106L275 138', 9)
    + P('M122 196H254V262H122z', 'paper', {g: 'gh'}) + P('M112 200C112 116 264 116 264 200z', 'coral', {g: 'gh'}) + line('M168 142C158 160 156 178 156 198', 5)
    + P('M174 262V240C174 218 206 218 206 240V262z', 'gold', {g: 0}) + line('M199 246v2', 6) + P('M136 218h20v18h-20z', 'gold', {g: 0, w: 5}) + P('M222 218h20v18h-20z', 'gold', {g: 0, w: 5})
    + line('M190 270C200 284 250 280 280 296', 5, C.paper!);
};
// The thread of the overlay starts as the last turn of the ball, walks down the hill and leaves the stamp.
const yarnThread = 'M322 176C356 196 350 230 312 242C264 256 268 290 316 285C364 280 392 292 420 299C452 307 480 300 516 281';

export type StampName = 'light' | 'fruit' | 'yarn' | 'cactus' | 'peak' | 'radio' | 'bloom' | 'comet';
type StampSpec = {w: number; h: number; border: string; art: (P: Part, pose: Pose) => string; mark: string; value: number; thread?: string; dark?: boolean};
export const STAMPS: Record<StampName, StampSpec> = {
  light: {w: 440, h: 580, border: 'coral', art: lighthouse, mark: 'M0 0q7 -11 14 0t14 0M0 13q7 -11 14 0t14 0', value: 1},
  fruit: {w: 600, h: 440, border: 'gold', art: fruit, mark: 'M14 -6C23 5 25 9 25 13A11 11 0 0 1 3 13C3 9 5 5 14 -6z', value: 2},
  yarn: {w: 600, h: 440, border: 'sky', art: yarn, mark: 'M0 10A10 10 0 1 1 14 15C6 16 2 6 12 4C24 3 28 10 32 16', value: 3, thread: yarnThread},
  cactus: {w: 440, h: 580, border: 'leaf', art: cactus, mark: 'M11 3A6 6 0 1 1 10.9 3zM11 -10v5M11 23v-5M-6 9h5M28 9h-5', value: 3},
  peak: {w: 600, h: 440, border: 'coral', art: peak, mark: 'M0 6L11 -6L22 6M0 18L11 6L22 18', value: 1},
  radio: {w: 600, h: 440, border: 'mint', art: radio, mark: 'M0 18A18 18 0 0 1 18 0M9 18A9 9 0 0 1 18 9', value: 2},
  bloom: {w: 440, h: 580, border: 'gold', art: bloom, mark: 'M11 -6V20M0 1L22 13M22 1L0 13', value: 1},
  comet: {w: 600, h: 440, border: 'sky', art: comet, mark: 'M11 -7L15 3L26 4L17 11L20 22L11 16L2 22L5 11L-4 4L7 3z', value: 2, dark: true},
};
const EDGE = 38, MAT = 28;
/** One stamp in its own units. `id` names its clip path: every copy in a scene needs its own. */
export const stamp = (name: StampName, {grain, pose = REST, id}: {grain: Grain | null; pose?: Pose; id: string}) => {
  const {w, h, border, art, mark, value, thread: t, dark} = STAMPS[name], mc = dark ? C.paper! : C.ink!, P = part(grain), o = EDGE + MAT, fw = w - o * 2, fh = h - o * 2;
  return `<clipPath id="${id}"><path d="M0 0H${fw}V${fh}H0z"/></clipPath>`
    + P(perforated(w, h, 17, 28), border, {g: 'gd', w: 0})
    + P(`M${EDGE} ${EDGE}H${w - EDGE}V${h - EDGE}H${EDGE}z`, 'paper', {g: 0})
    + `<g transform="translate(${o} ${o})"><g clip-path="url(#${id})">${art(P, pose)}</g>${path(`M0 0H${fw}V${fh}H0z`, 'none', C.ink!, W)}`
    + at(22, 28, 0, 1, line(mark, 6, mc)) + Array.from({length: value}, (_, i) => path(ell(fw - 24 - i * 20, 28, 6), mc)).join('')
    + (t ? line(t, 21) + line(t, 9, C.paper!) : '') + '</g>';
};
export const shadow = (name: StampName) => at(12, 16, 0, 1, path(perforated(STAMPS[name].w, STAMPS[name].h, 17, 28), C.bgDark!));
