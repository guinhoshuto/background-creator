// Unit drawings shared with the browser sources. No user data enters these SVG strings.
import {travel, turnOf, wholeCycles, type Clock} from '../corner-store/motion';

export const ink = '#1E201C';
export const bed = '#121510';
export const coal = '#303229';
export const sand = '#E4D3A9';
export const light = '#FFF0C7';
export const amber = '#FFB341';
export const brass = '#A2926A';
export const deep = '#75522E';
export const pitch = 18;
export const rate = 18;
export const beat = 100;
export type {Clock};
export const q = (v: number) => +v.toFixed(3);
export const series = (n: number, render: (i: number) => string) =>
  Array.from({length: Math.floor(n)}, (_, i) => render(i)).join('');
export const group = (transform: string, s: string) => '<g transform="' + transform + '">' + s + '</g>';
export const at = (x: number, y: number, s: string, k = 1) => group('translate(' + q(x) + ' ' + q(y) + ') scale(' + q(k) + ')', s);
export const rect = (x: number, y: number, w: number, h: number, c: string, a = 1) =>
  '<rect x="'+q(x)+'" y="'+q(y)+'" width="'+q(w)+'" height="'+q(h)+'" fill="'+c+'" opacity="'+q(a)+'"/>';
export const disc = (x: number, y: number, r: number, c: string, a = 1) =>
  '<circle cx="'+q(x)+'" cy="'+q(y)+'" r="'+q(r)+'" fill="'+c+'" opacity="'+q(a)+'"/>';
export const path = (d: string, c: string, w = 0, a = 1) => '<path d="'+d+'" '+
  (w ? 'fill="none" stroke="'+c+'" stroke-width="'+q(w)+'"' : 'fill="'+c+'"')+' opacity="'+q(a)+'"/>';
export const line = (x: number, y: number, x2: number, y2: number, c: string, w = 1, a = 1) =>
  path('M'+q(x)+' '+q(y)+'L'+q(x2)+' '+q(y2), c, w, a);
export const outline = (x: number, y: number, w: number, h: number, c: string, t = 1, a = 1) =>
  path('M'+x+' '+y+'h'+w+'v'+h+'h-'+w+'Z', c, t, a);
export const holeRow = (x: number, y: number, n: number, c: string, r = 3.5) =>
  series(n, i => disc(x + i * pitch, y, r, c));
export const slashes = (x: number, y: number, n: number, h: number, c: string, step = 8) =>
  path(series(n, i => 'M'+(x + i*step)+' '+(y+h)+'l'+h+' -'+h), c, step * 0.48);

// Three feed strokes per pitch, with a soft take-up in each ratchet tooth.
export const advance = (v: number) => {
  const p = v * 3;
  const t = Math.min(1, (p - Math.floor(p)) * 1.65);
  return (Math.floor(p) + t*t*(3-2*t)) / 3;
};
export const transport = (clock: Clock) => {
  const feed = travel(clock, rate, pitch);
  const seek = turnOf(clock, wholeCycles(clock, 6)) * Math.PI * 2;
  return {shift: advance(feed.offset / pitch) * pitch, speed: feed.speed, tune: (1 - Math.cos(seek)) / 2};
};

// A live mounting starts at frame zero. Only the indicated groups move afterwards.
export type Position = number | 'live';

// Vary the existing ink with the six-second tuning cycle, including on plain pieces.
export const printLevel = (tune: Position) => tune === 'live' ? 1 : 1 - 0.2 * tune;

// Kept for browser sources that still use the paper feed. No kit piece draws this strip.
// The mouth of the transport clips both ends of the strip. One extra hole enters as the last leaves.
export const tape = (x: number, y: number, w: number, shift: Position, c: string, radius = 3) => {
  const holes = (offset: number) => holeRow(offset - pitch,5,Math.ceil(w / pitch) + 2,c,radius);
  return '<svg x="'+x+'" y="'+y+'" width="'+w+'" height="10" overflow="hidden">'+
    (shift==='live' ? '<g data-feed="">'+holes(0)+'</g>' : holes(shift))+'</svg>';
};

export const needle = (marks: number,tune: number) => Math.round((marks-2)*tune)*6;
export const dial = (x: number, y: number, w: number, tune: Position, fg = sand, pin = amber) => {
  const marks = Math.floor(w / 6);
  const head = (pos: number) => path('M'+pos+' 20l5 -8 5 8Z',pin)+rect(pos+4,0,2,16,pin);
  return at(x, y, path(series(marks, i => 'M'+(i*6)+' 0v'+(i%5 ? 6 : 13)),fg,2,0.76)
    +(tune==='live' ? '<g data-needle="'+marks+'">'+head(0)+'</g>' : head(needle(marks,tune))));
};
