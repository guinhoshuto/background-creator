import {turnOf, wholeCycles} from '../../overlays/corner-store/motion';
import {
  amber, at, bed, brass, coal, deep, dial, disc, group, ink, light, line, outline, path, q, rect, sand, series, slashes, tape,
  transport, type Clock,
} from '../../overlays/late-signal/radio';

export const receiverSignal = (clock: Clock, seed: number) => {
  const {shift, tune} = transport(clock);
  const phase = 2 * Math.PI * (turnOf(clock, wholeCycles(clock, 3)) + seed / 31);
  return {type: 'receiver', opacity: 1, shift, tune, x: Math.cos(phase), y: Math.sin(phase)};
};
type Signal = ReturnType<typeof receiverSignal>;

const radial = (r: number, angle: number) => {
  const a = angle * Math.PI / 180;
  return q(r*Math.sin(a))+','+q(-r*Math.cos(a));
};
const arc = (r: number, start: number, end: number) =>
  'M'+radial(r,start)+'A'+r+' '+r+' 0 '+(end-start>180?1:0)+' 1 '+radial(r,end);
const pivot = (angle: number, s: string) => group('rotate('+q(angle)+')',s);
const bullsEye = (x: number, y: number, c: string) =>
  at(x, y, path('M-11 0H11M0 -11V11',c,2)+rect(-2,-2,4,4,c));

const paper = (night: boolean) => {
  const c = night ? sand : ink;
  return '<defs><pattern id="rx-grid" width="96" height="96" patternUnits="userSpaceOnUse">'+
    path(series(6,i => 'M'+(i*16+0.5)+' 0v96M0 '+(i*16+0.5)+'h96'),c,1,night?0.06:0.14)+
    rect(0,0,3,3,c,0.25)+'</pattern></defs>'+rect(0,0,1920,1080,'url(#rx-grid)');
};
const desk = ({shift,tune,x}: Signal, night: boolean) => {
  const c = night ? brass : ink;
  const marks = series(60, i => line(i%4?14:8,60+i*16,23,60+i*16,c,i%4?1:3,0.8));
  return paper(night)+marks+group('translate(1920 0) scale(-1 1)',marks)
    +[12,1058].map((y,i)=>at(40,y,
      tape(0,0,1820,shift,c,3)+rect(48+Math.round(tune*70)*24,2,36,6,night?amber:ink,0.8+0.16*x)+
      rect(1824,0,12,10,i?c:amber))).join('')
    +line(1494,40,1494,1040,c,1,0.65)+line(40,908,1482,908,c,1,0.65)
    +bullsEye(1494,908,c);
};

// One rigid mast built out from the same pair of legs at each cross member.
const tower = (gain: number) => {
  const half = (j: number) => 5+4*j;
  const y = (j: number) => -116+35*j;
  const truss = series(8, i => {
    const a = half(i), b = half(i+1);
    // Keep each brace independent. The miter of a single zig-zag pokes through the leg.
    return line(-a,y(i),a,y(i),bed,5)+line(a,y(i),-b,y(i+1),bed,5)
      +line(-a,y(i),b,y(i+1),bed,5);
  });
  return path('M-190 176L0 -102L196 185M-114 179L0 -29L115 171',bed,2)
    +line(-half(0),y(0),-half(8),y(8),bed,6)+line(half(0),y(0),half(8),y(8),bed,6)
    +truss+path('M-37 164H37M-30 164L-30 180M30 164L30 180M0 -116V-208',bed,8)
    +path('M-33 -118H33M-28 -92H28M-20 -153H20M-14 -178H14',bed,6)
    +path('M-31 -119V-136M31 -119V-136M-19 -152V-169M19 -152V-169',bed,4)
    +disc(0,-211,26,light,0.22*gain)+disc(0,-211,16,bed)+disc(0,-211,10,light)
    +disc(0,-211,6,amber,gain);
};

const ridge = () => {
  const pines = series(38, i => {
    const x = i*14-266, h = 12+(i*19%35);
    const y = 156 + Math.round(16*Math.sin(i/4)) + (i>19?10:0);
    return at(x,y,path('M0 -'+h+'L-9 0H9ZM-4 0H4V50H-4Z',ink));
  });
  return path('M-300 70L-242 96L-169 69L-140 98L-107 94L-54 126L0 110L62 128L153 63L189 79L222 62L300 90V290H-300Z',deep)
    +path('M-260 108L-174 124L-104 118L-60 140L55 128L108 130L180 112L266 138V285H-260Z',coal)
    +pines;
};

// The anchoring cables disappear behind the cutout, never across lit windows.
const foreground = () =>
  path('M-274 178Q-173 146 -98 181L-47 155H58L86 168L160 149L255 177V300H-274Z',bed)
    +path('M-139 180V147L-109 130L-79 147V180Z',bed)+rect(-128,151,12,11,amber)+rect(-110,151,8,11,light)
    +path('M76 180V155H128V180ZM70 155L82 142H124L134 155Z',bed)+rect(85,159,26,6,amber);

// Two sides of a transmission fan, phase-locked to the mast lamp. A hole in each sector
// leaves a black witness line between the printed orange and the illuminated edge.
const transmission = ({x,y}: Signal) => {
  const fan = series(5, i => {
    const r = 52+36*i;
    const phase = i*1.06;
    const energy = (1+x*Math.cos(phase)+y*Math.sin(phase))/2;
    const sector = arc(r,54,126);
    return path(sector,deep,22)+path(sector,amber,18,0.44+energy*0.56)
      +path(arc(r+6,54,126),light,4,energy)+path(arc(r-5,54,126),bed,2,0.5);
  });
  return at(0,-111,fan+group('scale(-1 1)',fan));
};

const scope = (s: Signal) => {
  const upper = path(arc(311,-139,139),brass,2)+path(arc(338,-132,132),brass,1)
    +series(121,i=>pivot((i-60)*2.25,rect(-1.5,-333,3,i%10?i%5?9:16:23,i%10?brass:light)))
    +series(13,i=>pivot((i-6)*22.5,rect(-3,-349,6,6,amber)))
    +pivot(-112+224*s.tune, path('M0 -292L-12 -320H12Z',amber)+rect(-3,-359,6,49,amber))
    +path(arc(301,-180,180-0.01),sand,2);
  const sky = '<defs><clipPath id="rx-glass"><circle r="282"/></clipPath>'+
    '<pattern id="rx-raster" width="5" height="5" patternUnits="userSpaceOnUse">'+rect(0,0,5,1,bed,0.16)+'</pattern></defs>';
  const sun = disc(0,0,282,amber)+rect(-282,-281,564,145,light,0.3)
    +rect(-282,-136,564,20,light,0.2)+rect(-282,1,564,86,deep,0.25)
    +path('M-282 -110H282M-282 -100H282M-282 -90H282M-282 -80H282',bed,2,0.22);
  const lands = sun+transmission(s)+ridge()+tower((1+s.x)/2)+foreground()+rect(-282,-282,564,564,'url(#rx-raster)');
  const plate = rect(-164,215,328,70,bed)+outline(-163,216,326,68,sand,2)
    +slashes(-143,238,5,25,amber,9)+dial(-62,241,132,s.tune)+holePair();
  return sky+disc(0,0,301,coal)+upper+'<g clip-path="url(#rx-glass)">'+lands+'</g>'+plate;
};
const holePair = () => disc(103,250,10,brass)+disc(135,250,10,amber);

// The only waveform is on the return monitor, with a probe reading the live trace.
const monitor = ({x,y,tune}: Signal) => {
  const h = (i: number) => q(5 + 49 * Math.pow(Math.sin(i*0.162),2) *
    (0.68 + 0.28*(x*Math.cos(i*0.4)+y*Math.sin(i*0.4))));
  return outline(0,0,224,82,brass)+series(50,i=>rect(12+i*4,41-h(i)/2,2,h(i),amber))
    +line(11,41,213,41,sand,1,0.6)+rect(12+tune*198,8,2,66,light);
};

export const receiverArt = (scene: 'desk' | 'station', s: Signal, background: string) => {
  if (scene === 'desk') return desk(s,background !== sand);
  return paper(true)+tape(70,20,1780,s.shift,sand)+tape(70,1050,1780,s.shift,sand)
    +outline(50,50,1820,980,sand,2)+rect(50,50,1820,73,sand)+slashes(76,66,7,41,ink,10)
    +line(93,862,1824,862,sand,2)+at(98,907,monitor(s))
    +line(891,497,1815,497,brass,1,0.7)+bullsEye(918,497,amber)+bullsEye(1788,497,amber)
    +at(1353,511,scope(s))+slashes(931,765,6,24,brass,9)+slashes(1695,765,6,24,brass,9);
};
