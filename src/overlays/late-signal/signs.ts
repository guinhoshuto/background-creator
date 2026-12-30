// The ticket, receipt, station strip and standalone SVGs share one 44-unit plate.
// A single ink keeps the impression legible on both paper and black tape.
import {amber, at, disc, group, path, series} from './radio';

export type EventKind = 'follower' | 'subscriber' | 'gifted' | 'tip' | 'cheer' | 'raid';
const arc = (d: string, c: string) => path(d,c,2.4);
const ring = (x: number,y: number,r: number,c: string) =>
  '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" stroke="'+c+'" fill="none" stroke-width="2.4"/>';

export const callSign = (c: string, pin = c) =>
  arc('M4 24A18 18 0 0 1 40 24M10 24A12 12 0 0 1 34 24M1 30H43M8 37H25',c)
  +disc(22,24,6,pin)+path('M22 24L35 3',pin,2.9)+disc(31,37,1.8,c)+disc(38,37,1.8,c);

const impression = (kind: EventKind,c: string,months: number) => {
  switch(kind) {
    case 'follower': return arc('M34 14A16 16 0 1 0 34 30M18 22H42M38 18V26',c)
      +disc(20,22,8,c)+disc(29,6,2,c)+disc(29,38,2,c);
    case 'gifted': return arc('M14 4V40M30 4V40M6 22H38',c)
      +disc(14,15,9,c)+ring(30,29,9,c)+disc(30,8,3,c)+disc(14,36,3,c);
    case 'tip': return path('M3 26A19 19 0 0 1 22 7V26Z',c)
      +arc('M27 7Q41 11 41 26H27ZM2 31H42M9 37H25',c)+disc(33,37,2.3,c);
    case 'cheer': return series(3,i=>group('rotate('+i*120+' 22 22)',
      arc('M22 18V2M15 6L18 16M29 6L26 16',c)+disc(22,3,2.6,c)))+disc(22,22,8,c);
    case 'raid': return arc('M4 5A17 17 0 0 1 4 39M15 5A17 17 0 0 1 15 39M26 5A17 17 0 0 1 26 39',c)
      +path('M3 12A10 10 0 0 1 3 32Z',c)+disc(22,22,2.9,c);
    // Each month turns one dot into a ray. The number beside it keeps counting after a year.
    case 'subscriber': return series(12,i=>group('rotate('+i*30+' 22 22)',
      i<months ? path('M22 1V10',c,3.1) : disc(22,4,1.55,c)))
      +ring(22,22,9.4,c)+disc(22,22,4.7,c);
  }
};

export const seal = (kind: EventKind,size: number,c = amber,months = 6) =>
  at(0,0,impression(kind,c,months),size / 44);
