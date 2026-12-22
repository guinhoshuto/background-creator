// Corner Store draft: the products of the approved board, ported by script from its products.js (same
// numbers, same order of random draws). Every shape is code; no lettering, no real brand. A product
// stands on (0,0), its bottom centre; `w` is its contour in local units.
import {
  BLUE, BLUE_DARK, CREAM, CREAM_DARK, GREEN, ICE, ORANGE, ORANGE_DARK, RED, RED_DARK, YELLOW, YELLOW_DARK, YELLOW_LIGHT,
  atScale, ball, checker, circle, clip, cylinder, ellipse, group, halftone, linear, misprint, outline, path, pick, rand, rect, silhouette, smooth, star,
} from './ink';

type Emblem = 'citrus' | 'chili' | 'fish' | 'leaf' | 'bolt' | 'burst' | 'swirl';
type Options = {a?: string; b?: string; c?: string; p?: string; em?: Emblem; lid?: number; hh?: number; q?: number};
type Draw = (w: number, options?: Options) => string;

// emblems, centred, radius q
export const citrus=(q: number,w: number,c=ORANGE): string =>{let s=circle(0,0,q,c,outline(BLUE,w))+circle(0,0,q*.84,CREAM);for(let i=0;i<8;i++){const a=i*Math.PI/4+.12,b=a+Math.PI/4-.24,z=q*.76,k=q*.13,m=(a+b)/2;s+=path(`M${Math.cos(m)*k} ${Math.sin(m)*k}L${Math.cos(a)*z} ${Math.sin(a)*z}A${z} ${z} 0 0 1 ${Math.cos(b)*z} ${Math.sin(b)*z}z`,c,c,q*.05)}return s};
const chili=(q: number,w: number): string =>group(0,0,-28,q/50,path('M-34 -16q8 -18 26 -12q10 32 52 34q-40 26 -66 6q-14 -12 -12 -28z',RED,BLUE,w*50/q)+path('M-34 -16q-12 -4 -14 -20M-36 -14q12 10 28 -12q-10 -14 -28 12z',GREEN,BLUE,w*50/q)+path('M-16 -2q8 14 26 16','none',CREAM,6));
const fish=(q: number,w: number,c=RED): string =>group(0,0,0,q/50,path('M-44 0q26 -34 62 -12l24 -18q-6 30 0 60l-24 -18q-36 22 -62 -12z',c,BLUE,w*50/q)+circle(-22,-6,5,BLUE_DARK)+path('M-6 -16q10 16 0 32M8 -14q8 14 0 28','none',CREAM,4.5));
const leaf=(q: number,w: number): string =>group(0,0,0,q/50,path('M0 46q-44 -30 -30 -72q34 2 32 46q8 -34 34 -34q6 40 -36 60z',GREEN,BLUE,w*50/q)+path('M-14 -4L2 40L18 4','none',CREAM,4.5));
export const bolt=(q: number,w: number,c=YELLOW): string =>path('M10 -50L-30 8H-4L-14 50L32 -12H6L22 -50z',c,BLUE,w*50/q,`transform="scale(${q/50})"`);
const burst=(q: number,w: number,c=YELLOW,n=14): string =>path(star(n,q*.76,q,.1),c,BLUE,w);
const swirl=(q: number,w: number,a=CREAM,b=RED): string =>{let d='';for(let i=0;i<=54;i++){const t=i/54*Math.PI*4.3,z=q*.08+q*.68*i/54;d+=(i?'L':'M')+(Math.cos(t)*z).toFixed(1)+' '+(Math.sin(t)*z).toFixed(1)}let e='';for(let i=0;i<=72;i++){const t=i/72*Math.PI*2,z=q*(1+.07*Math.cos(t*12));e+=(i?'L':'M')+(Math.cos(t)*z).toFixed(1)+' '+(Math.sin(t)*z).toFixed(1)}return path(e+'z',a,BLUE,w)+path(d,'none',b,q*.17)};
const EM: Record<Emblem, (q: number, w: number) => string> = {citrus,chili,fish,leaf,bolt,burst,swirl};

const can=(w: number, {a=RED,b=BLUE,p=CREAM,em='citrus'}: Options = {}): string =>{const d='M-62 -178q-2 -10 8 -16q54 -14 108 0q10 6 8 16v158q0 12 -10 18q-52 14 -104 0q-10 -6 -10 -18z';
return misprint(d,a,w,halftone(a,cylinder(0,62),-64,-200,128,212)+checker(-66,-172,132,22,11,p,b,cylinder(0,62))+checker(-66,-34,132,22,11,p,b,cylinder(0,62))+path('M-70 -132q70 22 140 0v78q-70 22 -140 0z',p,BLUE,w*.8)+clip('M-70 -132q70 22 140 0v78q-70 22 -140 0z',halftone(p,cylinder(0,62),-64,-134,128,104))+path('M-70 -132q70 22 140 0v78q-70 22 -140 0z','none',BLUE,w*.8)+path('M-50 -146v12M-50 -46v8','none',CREAM,7))
+group(0,-84,0,1,burst(40,w*.7,YELLOW,16)+EM[em](26,w*.6))
+path('M-55 -192q55 16 110 0','none',BLUE,w*.8)+ellipse(0,-196,53,11,ICE,outline(BLUE,w))+ellipse(0,-197,18,4,'none',outline(BLUE,w*.7))};

const shortcan=(w: number, {a=GREEN,b=YELLOW,em='fish'}: Options = {}): string =>{const d='M-74 -92q74 16 148 0v82q-74 18 -148 0z';return misprint(d,a,w,halftone(a,cylinder(0,74),-76,-94,152,108)+rect(-80,-66,160,8,CREAM)+rect(-80,-22,160,8,CREAM))+ellipse(0,-94,74,14,ICE,outline(BLUE,w))+ellipse(0,-95,58,9,'none',outline(BLUE,w*.6))+ellipse(0,-42,42,25,b,outline(BLUE,w*.8))+group(0,-42,0,1,EM[em](26,w*.6))};

const bottle=(w: number, {a=GREEN,b=YELLOW,c=RED,em='leaf'}: Options = {}): string =>{const d='M-18 -300h36v46q0 26 20 46q12 14 12 34v160q0 14 -14 14h-72q-14 0 -14 -14v-160q0 -20 12 -34q20 -20 20 -46z';
return misprint(d,a,w,halftone(a,(x,y)=>cylinder(0,y<-240?20:50)(x),-52,-302,104,306)+path('M-36 -182v24M-36 -30v14','none',CREAM,9))+path('M-50 -150h100v104h-100z',b,BLUE,w*.9)+clip('M-50 -150h100v104h-100z',halftone(b,cylinder(0,50),-50,-150,100,106))+path('M-50 -150h100v104h-100z','none',BLUE,w*.9)+rect(-50,-150,100,12,CREAM)+rect(-50,-58,100,12,CREAM)+path('M-50 -138h100M-50 -58h100','none',BLUE,w*.6)+group(0,-98,0,1,EM[em](30,w*.6))+misprint('M-23 -326h46v32h-46z',c,w,'')+path('M-10 -320v20M4 -320v20','none',BLUE,w*.55)};

const carton=(w: number, {a=GREEN,b=RED,em='leaf'}: Options = {}): string =>path('M42 -168l30 -10l0 164l-30 14z',CREAM_DARK,BLUE,w)+clip('M42 -168l30 -10l0 164l-30 14z',halftone(CREAM_DARK,()=>.5,40,-180,34,184))+path('M42 -168l-14 -50l22 -4l22 44z',a,BLUE,w)
+misprint('M-62 -168h104v168h-104z',CREAM,w,halftone(CREAM,linear(-10,-120,42,-60,.8),-62,-168,104,120)+path('M-70 -74q28 -26 56 0t60 0v90h-116z',a,BLUE,w*.8)+clip('M-70 -74q28 -26 56 0t60 0v90h-116z',halftone(a,linear(-30,-70,46,0),-62,-90,106,92))+checker(-62,-12,104,14,7,CREAM,b))+misprint('M-62 -168l20 -50h70l14 50z',a,w,halftone(a,linear(-30,-200,42,-168),-62,-218,106,52))+misprint('M-44 -242h74v26h-74z',a,w)+group(-10,-118,0,1,EM[em](30,w*.6));

const juice=(w: number, {a=ORANGE,b=CREAM,em='citrus'}: Options = {}): string =>path('M10 -150l18 -56l26 -6','none',BLUE,w*2.6)+path('M10 -150l18 -56l26 -6','none',CREAM,w*1.1)+misprint('M-46 -152h92v152h-92z',a,w,halftone(a,linear(-20,-120,50,-10),-46,-152,94,154)+checker(-46,-22,92,24,12,b,a))+ellipse(0,-84,34,34,b,outline(BLUE,w*.8))+group(0,-84,0,1,EM[em](24,w*.6));

const box=(w: number, {a=BLUE,b=YELLOW,em='burst',hh=196}: Options = {}): string =>path(`M56 -${hh}l26 -14v${hh-6}l-26 20z`,RED_DARK===a?a:BLUE_DARK,BLUE,w)+misprint(`M-64 -${hh}h120v${hh}h-120z`,a,w,halftone(a,linear(-30,-hh*.9,64,-hh*.4,.9),-64,-hh,122,hh)+path(`M-70 -${hh*.42}L70 -${hh*.62}V20H-70z`,b,BLUE,w*.8)+clip(`M-70 -${hh*.42}L70 -${hh*.62}V20H-70z`,halftone(b,linear(-30,-hh*.4,60,0),-64,-hh*.64,122,hh*.64))+checker(-64,-20,120,24,10,CREAM,RED))+path(`M-64 -${hh}l26 -14h120l-26 14z`,CREAM,BLUE,w)+group(-4,-hh*.56,-6,1,burst(40,w*.7,CREAM,12)+EM[em==='burst'?'bolt':em](26,w*.6));

const jar=(w: number, {a=ORANGE,b=RED,em='citrus'}: Options = {}): string =>misprint('M-52 -112q0 -14 14 -14h76q14 0 14 14v98q0 14 -14 14h-76q-14 0 -14 -14z',a,w,halftone(a,cylinder(0,52),-52,-126,104,128)+path('M-38 -112v18','none',CREAM,8))+path('M-52 -78h104v52h-104z',CREAM,BLUE,w*.8)+clip('M-52 -78h104v52h-104z',halftone(CREAM,cylinder(0,52),-52,-78,104,54))+path('M-52 -78h104v52h-104z','none',BLUE,w*.8)+group(0,-52,0,1,EM[em](21,w*.6))+misprint('M-50 -156h100v30h-100z',CREAM,w,checker(-50,-156,100,30,10,CREAM,b));

const onigiri=(w: number): string =>misprint('M-16 -116q16 -18 32 0l48 86q10 26 -16 30h-96q-26 -4 -16 -30z',CREAM,w,halftone(CREAM,(x,y)=>smooth(.1,1,(x*.9+(y+110)*.32)/78),-66,-124,132,128))+path('M-27 -58h54v58h-54z',BLUE_DARK,BLUE,w)+path('M-18 -48v34M-6 -50v14','none',BLUE,4)+circle(0,-84,9,RED,outline(BLUE,w*.7));

const orange=(w: number, {q=56}: Options = {}): string =>group(0,-q,0,1,circle(w*.7,w*.6,q,ORANGE)+clip(`M${-q} 0a${q} ${q} 0 1 0 ${2*q} 0a${q} ${q} 0 1 0 ${-2*q} 0z`,circle(0,0,q,ORANGE)+halftone(ORANGE,ball(0,0,q),-q,-q,2*q,2*q))+circle(0,0,q,'none',outline(BLUE,w))+path(`M2 ${-q+4}q0 -26 32 -30q0 30 -32 30`,GREEN,BLUE,w*.85)+path(`M${-q*.58} ${-q*.26}q10 -22 30 -28`,'none',CREAM,q*.14));

const candy=(w: number, {a=RED,b=CREAM}: Options = {}): string =>path('M-34 -22l-34 -18q10 18 0 36zM34 -22l34 -18q-10 18 0 36z',b,BLUE,w)+misprint('M0 -44a34 22 0 1 0 .1 0z',a,w,path('M-20 -46l16 48M2 -46l16 48','none',b,8)+halftone(a,ball(0,-22,34,.9),-34,-44,70,46));



const bag=(w: number, {a=GREEN,b=CREAM,em='chili'}: Options = {}): string =>{const d='M-80 -214h160q-14 104 0 214h-160q14 -110 0 -214z';return misprint(d,a,w,halftone(a,(x,y)=>Math.max(cylinder(0,82)(x),.7*smooth(-60,-14,y)),-82,-216,164,218)+path('M-60 -168q-6 40 -4 80','none',CREAM,7))+path('M-77 -190h154M-77 -24h154','none',BLUE,w*.8)+Array.from({length:12},(_,i)=>path(`M${-66+i*12} -210v16M${-66+i*12} -19v15`,'none',BLUE,w*.55)).join('')+group(0,-108,0,1,burst(56,w*.8,b,13)+EM[em](34,w*.7))};


const egg=(w: number,q=60): string =>misprint(`M${-q} 0a${q} ${q*.72} 0 1 0 ${2*q} 0a${q} ${q*.72} 0 1 0 ${-2*q} 0z`,CREAM,w,halftone(CREAM,(x,y)=>ball(0,0,q)(x,y/.72),-q,-q*.72,2*q,q*1.44))+ellipse(q*.04,0,q*.56,q*.42,ORANGE)+clip(`M${-q*.52} 0a${q*.56} ${q*.42} 0 1 0 ${q*1.12} 0a${q*.56} ${q*.42} 0 1 0 ${-q*1.12} 0z`,halftone(ORANGE,(x,y)=>ball(q*.04,0,q*.56)(x,y/.75),-q*.54,-q*.44,q*1.16,q*.88))+ellipse(q*.04,0,q*.56,q*.42,'none',outline(BLUE,w*.8))+path(`M${-q*.3} ${-q*.1}q${q*.1} ${-q*.2} ${q*.34} ${-q*.2}`,'none',CREAM,q*.1);

// the giant: a noodle bowl seen a little from above, lid peeled back
const bowl=(w: number, {a=RED,b=YELLOW,lid=1}: Options = {}): string =>{const op='M-190 -200a190 62 0 1 0 380 0a190 62 0 1 0 -380 0z';let nd='';for(let i=0;i<11;i++){const y=-252+i*10.5;nd+=path(`M-196 ${y+rand(-4,4)}`+Array.from({length:8},(_,k)=>`q${24.5} ${(k%2?16:-16)+rand(-3,3)} 49 ${rand(-2,2)}`).join(''),'none',BLUE,13)+path(`M-196 ${y}`+Array.from({length:8},(_,k)=>`q24.5 ${k%2?16:-16} 49 0`).join(''),'none',i%2?YELLOW:YELLOW_LIGHT,8)}
return (lid?path('M-176 -222q-84 -56 -36 -156q150 -76 322 -14q34 76 -6 118q-150 -44 -280 52z',CREAM_DARK,BLUE,w)+clip('M-176 -222q-84 -56 -36 -156q150 -76 322 -14q34 76 -6 118q-150 -44 -280 52z',rect(-260,-460,440,280,CREAM)+halftone(CREAM,(x,y)=>smooth(-370,-215,y-.0011*(x+30)**2+18)*.95,-250,-450,400,260))+path('M-176 -222q-84 -56 -36 -156q150 -76 322 -14q34 76 -6 118q-150 -44 -280 52z','none',BLUE,w):'')
+path(op,CREAM,BLUE,w)+clip('M-176 -200a176 52 0 1 0 352 0a176 52 0 1 0 -352 0z',rect(-190,-262,380,130,ORANGE_DARK)+nd)+path('M-176 -200a176 52 0 1 0 352 0a176 52 0 1 0 -352 0z','none',BLUE,w*.8)
+(lid?path('M58 -318L132 -324L150 -196L76 -186z',BLUE_DARK,BLUE,w)+path('M76 -300l8 88','none',BLUE,7):'')
+group(-84,-214,-10,1,egg(w*.9,62))+group(20,-196,8,1,swirl(44,w*.9))+group(-14,-240,0,1,circle(0,0,13,GREEN,outline(BLUE,w*.7))+circle(0,0,4,CREAM))+group(-150,-186,0,1,circle(0,0,11,GREEN,outline(BLUE,w*.7))+circle(0,0,4,CREAM))+group(82,-178,0,1,circle(0,0,12,GREEN,outline(BLUE,w*.7))+circle(0,0,4,CREAM))
+(()=>{const d='M-196 -196q0 64 196 64t196 -64l-34 150q-8 42 -58 46h-208q-50 -4 -58 -46z';return misprint(d,a,w,halftone(a,cylinder(0,196),-196,-200,392,204)+path('M-200 -128q200 68 400 0v64q-200 60 -400 0z',b,BLUE,w*.8)+clip('M-200 -128q200 68 400 0v64q-200 60 -400 0z',halftone(b,cylinder(0,190),-196,-130,392,104))+Array.from({length:15},(_,i)=>{const x=-196+i*28,y=-96+22*(1-(x/200)**2);return path(`M${x} ${y+30}l14 -44l14 44z`,RED)}).join('')+path('M-200 -128q200 68 400 0M-200 -64q200 60 400 0','none',BLUE,w*.8)+path('M-172 -140q2 26 6 44','none',CREAM,12))+path('M-190 -200a190 62 0 0 0 380 0l8 6q-6 74 -198 74t-198 -74z',CREAM,BLUE,w)+clip('M-190 -200a190 62 0 0 0 380 0l8 6q-6 74 -198 74t-198 -74z',halftone(CREAM,cylinder(0,198),-198,-202,396,84))+path('M-190 -200a190 62 0 0 0 380 0l8 6q-6 74 -198 74t-198 -74z','none',BLUE,w)+group(-20,-62,0,1,burst(56,w*.8,CREAM,14)+chili(36,w*.8))})()};

const PRODUCTS: Record<string, Draw> = {can, shortcan, bottle, carton, juice, box, jar, onigiri, orange, candy, bag, bowl};
/**
 * Stands a product on (x, y): its contour stays `px` wide on screen at any scale. `shadow` is
 * [dx, dy, colour]: the product's own silhouette in one flat colour, down and to the right.
 */
export const put = (name: string, x: number, y: number, scale: number, angle = 0, px = 6, options: Options = {}, shadow: readonly [number, number, string] | null = null): string => {
  const draw = () => atScale(scale, () => PRODUCTS[name]!(px / scale, options));
  const under = shadow ? group(x + shadow[0], y + shadow[1], angle, scale, silhouette(shadow[2], draw)) : '';
  return under + group(x, y, angle, scale, draw());
};

// a shelf with facings: one product repeats 1 to 4 times, as in a real store
/** Heights of the shelf products at scale 1, straw and cap included. */
const HEIGHT: Record<string, number> = {can: 208, bottle: 328, carton: 244, box: 212, jar: 158, bag: 216, juice: 214};
const STOCK: readonly (readonly [string, number, number, Options])[] =[['can',.74,96,{a:RED}],['can',.74,96,{a:GREEN,b:RED,em:'leaf'}],['can',.74,96,{a:ORANGE,b:BLUE,em:'bolt'}],['bottle',.58,64,{}],['bottle',.58,64,{a:ORANGE,b:CREAM,c:GREEN,em:'citrus'}],['bottle',.58,64,{a:BLUE,b:YELLOW,c:CREAM,em:'fish'}],['carton',.72,104,{}],['carton',.72,104,{a:BLUE,b:GREEN,em:'citrus'}],['box',.8,122,{}],['box',.76,116,{a:GREEN,b:ORANGE,em:'leaf'}],['box',.7,108,{a:RED,b:CREAM,em:'chili'}],['jar',.92,102,{}],['jar',.92,102,{a:RED,b:BLUE,em:'chili'}],['bag',.74,122,{}],['bag',.74,122,{a:RED,b:YELLOW,em:'fish'}],['bag',.74,122,{a:BLUE,b:CREAM,em:'citrus'}],['juice',.86,86,{}],['juice',.86,86,{a:GREEN,b:YELLOW,em:'leaf'}],['shortcan',.62,98,{}],['shortcan',.62,98,{a:RED,b:CREAM,em:'chili'}]];
/** `hidden(left, right, top)` leaves a facing out of the drawing, but keeps its place and its random draws. */
export const shelf=(x0: number,x1: number,y: number,k=1,px=4,hidden: (left: number, right: number, top: number) => boolean = () => false): string =>{let s='',x=x0,last=-1;while(x<x1){let i: number;do i=Math.floor(rand(0,1)*STOCK.length);while(i===last);last=i;const [n,z,wd,o]=STOCK[i]!;const m=n==='box'?1+Math.floor(rand(0,1)*2):1+Math.floor(rand(0,1)*3);for(let j=0;j<m&&x<x1;j++){x+=wd*k/2;
if(n==='shortcan'){for(let q=0;q<2;q++)s+=put(n,x,y-q*62*k,z*k,0,px,o)}else{const tilt=rand(-1.5,1.5),top=y-(HEIGHT[n]??0)*z*k;if(!hidden(x-wd*k/2,x+wd*k/2,top))s+=put(n,x,y,z*k,tilt,px,o)}x+=wd*k/2}x+=rand(2,10)*k}return s};
export const board=(x0: number,x1: number,y: number,h=22): string =>rect(x0,y+h,x1-x0,16,YELLOW_DARK)+path(`M${x0} ${y}h${x1-x0}v${h}h${x0-x1}z`,CREAM,BLUE,5)+(()=>{let s='';for(let x=x0+40;x<x1-40;x+=rand(120,210)){const f=pick([YELLOW,RED,GREEN]);s+=path(`M${x} ${y+3}h56v${h+6}h-56z`,f,BLUE,4)+path(`M${x+10} ${y+13}h24M${x+10} ${y+21}h36`,'none',f===YELLOW?BLUE:CREAM,4)}return s})();
