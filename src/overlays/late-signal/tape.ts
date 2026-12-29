// Ticket, selector and dial geometry in box pixels. Where a ticket is blank the Studio
// can print a label, a time or an event seal. No user text goes through this module.
import {
  amber, at, bed, brass, coal, dial, disc, group, ink, light, line, outline, q, rect,
  printLevel, sand, slashes, transport, type Clock, type Position,
} from './radio';
import {callSign,seal,type EventKind} from './signs';
export {seal} from './signs';

export const chatHeader = 62;
export const ticketStub = (height: number) => height < 80 ? 54 : height < 140 ? 82 : 112;
export const rail = 12;
export const head = 42;
export const rim = 22;
export const drop = 6;

const position = (clock: Clock | 'live'): Position => clock==='live' ? clock : transport(clock).tune;
export const intensity = (tune: number) => 0.25+0.75*Math.floor(tune*3.999)/3;
const lamp = (x: number, y: number, tune: Position) =>
  disc(x,y,9,bed)+disc(x,y,6,amber)+(tune==='live'
    ? '<g data-lamp="" opacity="0.25">'+disc(x-1,y-1,3,light)+'</g>'
    : disc(x-1,y-1,3,light,intensity(tune)));
const stock = (w: number, h: number, shade: boolean, tune: Position) =>
  (shade ? rect(drop,drop,w,h,bed,0.76) : '')+rect(0,0,w,h,ink)+outline(1,1,w-2,h-2,brass,2,printLevel(tune));

export const chatArt = (w: number, h: number, decorated: boolean, clock: Clock | 'live') => {
  const tune = position(clock);
  const header = rect(1,1,w-2,chatHeader-1,sand);
  return stock(w,h,true,tune)+header
    +(decorated ? at(6,11,callSign(ink),0.9)+lamp(w-20,30,tune) : '');
};

const ring = (r: number, c: string, width: number, opacity = 1) =>
  '<circle r="'+q(r)+'" fill="none" stroke="'+c+'" stroke-width="'+width+'" opacity="'+q(opacity)+'"/>';
export const wheel = (r: number, decorated: boolean, clock: Clock) => {
  const {tune} = transport(clock);
  const bands = ring(r-11,ink,22)+ring(r-1,brass,2,printLevel(tune))+ring(r-21,sand,2);
  // Only the twelve o'clock selector remains. It lights at its original stop.
  const selector = decorated ? rect(-12,-r,24,22,ink)+rect(-9,-r+2,18,18,Math.round(tune*3)===0?amber:sand)
    +rect(-2,-r+4,4,14,ink) : '';
  return bands+selector;
};

export const ticketArt = (w: number, h: number, decorated: boolean, clock: Clock | 'live',
  glyph?: EventKind, flat = false) => {
  const tune = position(clock);
  const base = stock(w,h,!flat,tune);
  if (!decorated) return base;
  const stub = ticketStub(h);
  const scale = h<80 ? 0.68 : h<140 ? 1.15 : 1.62;
  const badge = glyph ? at(stub/2-22,h/2-22,clock==='live'
    ? '<g data-seal="">'+seal(glyph,44,amber,0)+'</g>' : seal(glyph,44))
    : at(stub/2-22*scale,h/2-22*scale,callSign(sand,amber),scale);
  const stubArt = rect(2,2,stub-2,h-4,coal)+line(stub,4,stub,h-4,sand,2)+badge;
  const meter = w>=600 || h>=200 ? dial(w-126,h-33,102,tune) : '';
  return base+stubArt+meter;
};

export const windowArt = (w: number, h: number, decorated: boolean, clock: Clock) => {
  const {tune} = transport(clock);
  const a = -rail, b = -head, full = w+rail*2;
  const flank = rect(a,0,rail,h,ink);
  // The four strips meet at the outside edge. The shadow is a pair of strips too,
  // never a translated solid box that could paint the camera.
  const housing = rect(w+rail,b+drop,drop,h+head+rail,bed,0.78)+rect(a+drop,h+rail,full,drop,bed,0.78)
    +rect(a,b,full,head,ink)+rect(a,h,full,rail,ink)+flank+group('translate('+w+' 0) scale(-1 1)',flank)
    +outline(a+1,b+1,full-2,h+head+rail-2,brass,2,decorated ? 1 : printLevel(tune));
  const trim = rect(a+4,b+4,full-8,30,coal);
  if (!decorated) return housing+trim;
  const wide = w>=850;
  // The game title widget uses the wider label. Both leave the paper clear for text.
  const module = w>=1200 ? 210 : 109;
  const meter = dial(module+8,b+10,wide ? 416 : Math.min(114,w-170),tune);
  const tag = rect(a+4,b+4,module,30,sand)+slashes(0,b+11,4,15,ink,5);
  return housing+trim+tag+meter+lamp(w-16,b+19,tune);
};

export const screenArt = (w: number,h: number,clock: Clock) => {
  const {tune} = transport(clock);
  // The four translucent bands meet without overlapping or painting inside the window.
  const stockAlpha = 0.86 * printLevel(tune);
  return rect(0,0,w,rail,ink,stockAlpha)+rect(0,h-rail,w,rail,ink,stockAlpha)
    +rect(0,rail,rail,h-rail*2,ink,stockAlpha)+rect(w-rail,rail,rail,h-rail*2,ink,stockAlpha);
};
