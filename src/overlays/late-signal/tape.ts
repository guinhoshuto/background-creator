// Film, selector and dial geometry in box pixels. Where a ticket is blank the Studio
// can print a label, a time or an event seal. No user text goes through this module.
import {
  amber, at, bed, brass, callSign, coal, dial, disc, group, ink, light, line, outline, path, q, rect,
  sand, series, slashes, tape, transport, type Clock,
} from './radio';

export const chatHeader = 62;
export const ticketStub = (height: number) => height < 80 ? 54 : height < 140 ? 82 : 112;
export const rail = 12;
export const head = 42;
export const rim = 22;
export const drop = 6;


// A punch plate is a nine by nine matrix. Follow, subscription, gift, tip, cheer and raid.
const marks = {
  follower: ['000010000','000111000','000111000','011111110','111111111','011111110','000111000','000111000','000010000'],
  subscriber: ['000010000','000111000','001111100','011101110','111000111','011101110','001111100','000111000','000010000'],
  gifted: ['011000110','100101001','011111110','111101111','000000000','011101110','011101110','011101110','011101110'],
  tip: ['000111111','000111111','000000111','000001011','000110011','001100011','011000000','110000000','100000000'],
  cheer: ['000010000','000111000','001111100','001111100','010111010','100010001','011000110','001101100','000010000'],
  raid: ['110011000','111011100','011101110','001110111','000110011','001110111','011101110','111011100','110011000'],
};
export const seal = (kind: keyof typeof marks, size: number, color = amber) => {
  const cells = marks[kind];
  const d = cells.map((row, j) => Array.from(row, (value, i) =>
    value === '1' ? 'M'+i+' '+j+'h1v1h-1Z' : '').join('')).join('');
  return at(0,0,path(d,color),size / 9);
};

const lamp = (x: number, y: number, v: number) =>
  disc(x,y,9,bed)+disc(x,y,6,amber)+disc(x-1,y-1,3,light,0.25+0.75*v);
const snap = (n: number) => Math.floor(n * 3.999) / 3;
const stock = (w: number, h: number, shade: boolean) =>
  (shade ? rect(drop,drop,w,h,bed,0.76) : '')+rect(0,0,w,h,ink)+outline(1,1,w-2,h-2,brass,2);

export const chatArt = (w: number, h: number, decorated: boolean, clock: Clock) => {
  const {shift,tune} = transport(clock);
  const header = rect(1,1,w-2,chatHeader-1,sand);
  return stock(w,h,true)+header+tape(10,h-14,w-20,shift,brass,2.5)
    +(decorated ? slashes(10,17,3,26,ink,7)+at(w-111,14,dial(0,4,72,tune,ink,ink))
      +lamp(w-20,30,snap(tune))+line(w-121,10,w-121,52,ink,2) : '');
};

// The counter advances in the negative space outside the text rectangle.
const ring = (r: number, c: string, width: number) =>
  '<circle r="'+q(r)+'" fill="none" stroke="'+c+'" stroke-width="'+width+'"/>';
export const wheel = (r: number, decorated: boolean, clock: Clock) => {
  const {tune, shift} = transport(clock);
  const tickRadius = r-11;
  const count = Math.max(16, 4*Math.round(2*Math.PI*tickRadius/72));
  return ring(r-11,ink,22)+ring(r-1,brass,2)+ring(r-21,sand,2)
    +group('rotate('+q(360*shift/18/count)+')',series(count,i=>
      group('rotate('+q(i*360/count)+')',disc(0,-tickRadius,3,brass))))
    +(decorated ? series(4,i=>group('rotate('+(90*i)+')',
      rect(-12,-r,24,22,ink)+rect(-9,-r+2,18,18,i===Math.round(tune*3)?amber:sand)
      +rect(-2,-r+4,4,14,ink))) : '');
};

export const ticketArt = (w: number, h: number, decorated: boolean, clock: Clock,
  glyph?: keyof typeof marks, flat = false) => {
  const {shift,tune} = transport(clock);
  const stub = ticketStub(h);
  const radius = h<80 ? 2 : 3;
  const holes = tape(9,6,stub-18,shift,sand,radius)+tape(9,h-16,stub-18,shift,sand,radius);
  const blank = !decorated;
  const scale = h<80 ? 0.68 : h<140 ? 1.15 : 1.62;
  const badge = glyph ? at(stub/2-22,h/2-22,seal(glyph,44))
    : at(stub/2-21*scale,h/2-21*scale,callSign(sand,amber),scale);
  const big = h >= 200;
  const stubArt = rect(2,2,stub-2,h-4,coal)+line(stub,4,stub,h-4,sand,2)+holes+badge;
  const meter = w>=600 || big ? dial(w-126,h-33,102,tune)
    : slashes(w-43,9,4,10,brass,6);
  return stock(w,h,!flat)+(blank ? tape(12,h-12,w-24,shift,brass,2) :
    stubArt+(big ? tape(stub+16,9,w-stub-32,shift,brass,2.5)+lamp(stub/2,42,snap(tune)) : '')+meter);
};

export const windowArt = (w: number, h: number, decorated: boolean, clock: Clock) => {
  const {shift,tune} = transport(clock);
  const a = -rail, b = -head, full = w+rail*2;
  const flank = rect(a,0,rail,h,ink)+rect(a+3,8,4,24,amber)+rect(a+3,h-32,4,24,amber);
  // The four strips meet at the outside edge. The shadow is a pair of strips too,
  // never a translated solid box that could paint the camera.
  const housing = rect(w+rail,b+drop,drop,h+head+rail,bed,0.78)+rect(a+drop,h+rail,full,drop,bed,0.78)
    +rect(a,b,full,head,ink)+rect(a,h,full,rail,ink)+flank+group('translate('+w+' 0) scale(-1 1)',flank)
    +outline(a+1,b+1,full-2,h+head+rail-2,brass,2);
  const strip = tape(0,h+1,w,shift,sand,2.7);
  const trim = rect(a+4,b+4,full-8,30,coal);
  if (!decorated) return housing+trim+strip;
  const wide = w>=820;
  const module = wide ? 210 : 109;
  const meter = dial(module+8,b+10,wide ? 416 : Math.min(114,w-170),tune);
  const tag = rect(a+4,b+4,module,30,sand)+slashes(0,b+11,4,15,ink,5);
  return housing+trim+strip+tag+meter+lamp(w-16,b+19,snap(tune))
    +(wide ? slashes(w-300,b+11,13,16,brass,7) : '');
};

export const screenArt = (w: number,h: number,clock: Clock) => {
  const {shift} = transport(clock);
  // Translucent stock takes on a little of the scene beneath it. The index
  // marks stay opaque and the four bands never overlap inside the window.
  const stockAlpha = 0.86;
  return rect(0,0,w,rail,ink,stockAlpha)+rect(0,h-rail,w,rail,ink,stockAlpha)
    +rect(0,rail,rail,h-rail*2,ink,stockAlpha)+rect(w-rail,rail,rail,h-rail*2,ink,stockAlpha)
    +tape(rail,1,w-24,shift,sand)+tape(rail,h-11,w-24,shift,sand)
    +[0,w-rail].map(x=>rect(x,0,rail,66,amber)+rect(x,h-66,rail,66,amber)).join('');
};
