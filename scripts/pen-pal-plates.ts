// Bakes the grain plates of the Pen Pal Post stamps (src/backgrounds/pen-pal/plates.ts): every grained part
// of every stamp, drawn by the same live filter, in the same Chrome Headless Shell the renders use, near the
// size each row of the crowd shows it. Writes public/pen-pal/<row>/<key>.png and
// src/backgrounds/pen-pal/plates.json.
//   node --import tsx scripts/pen-pal-plates.ts            (waits for the machine-wide render slot)
//   node --import tsx scripts/pen-pal-plates.ts --density 2 (more plate pixels per screen pixel)
import {ensureBrowser} from '@remotion/renderer';
import {mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {PNG} from 'pngjs';
import {BACK, FRONT} from '../src/backgrounds/pen-pal/crowd';
import {plateFile, plateKey, type PlateManifest, type PlateRow} from '../src/backgrounds/pen-pal/plates';
import {STAMPS, defs, liveGrain, stamp, type StampName} from '../src/backgrounds/pen-pal/stamps';
import {projectRoot} from './export';
import {runProcess} from './process';
import {withRenderSlot} from './render-slot';

const PAGE = 2000;
type Part = {row: PlateRow; key: string; scale: number; body: string};
type Box = {x: number; y: number; w: number; h: number};

/** Every grained part of the crowd, once per row, at the widest size the row shows its stamp. */
export const grainedParts = (density = 1): Part[] => (['back', 'front'] as const).flatMap((row) => {
  const parts = new Map<string, Part>();
  for (const name of Object.keys(STAMPS) as StampName[]) {
    const widths = (row === 'back' ? BACK : FRONT).filter(([entry]) => entry === name).map(([, , , width]) => width);
    if (widths.length === 0) continue;
    const scale = Math.max(...widths) / STAMPS[name].w * density;
    stamp(name, {id: 'bake', grain: (d, shade, gradient) => {
      const key = plateKey(d, shade, gradient);
      if (!parts.has(key)) parts.set(key, {row, key, scale, body: liveGrain(d, shade, gradient)});
      return '';
    }});
  }
  return [...parts.values()];
});

const page = (width: number, height: number, body: string, script = '') =>
  `<!doctype html><meta charset="utf-8"><style>html,body{margin:0;background:transparent}svg{display:block}</style><svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${defs}</defs>${body}</svg>${script}`;

const bake = async (density: number) => {
  const browser = await ensureBrowser({logLevel: 'error'});
  if (!('path' in browser)) throw new Error('No Chrome Headless Shell for the bake.');
  const scratch = mkdtempSync(path.join(tmpdir(), 'pen-pal-plates-'));
  const flags = ['--hide-scrollbars', '--force-device-scale-factor=1', '--default-background-color=00000000', `--user-data-dir=${path.join(scratch, 'profile')}`];
  const shell = (args: string[]) => runProcess(browser.path, [...flags, ...args]);
  try {
    const parts = grainedParts(density);
    // First pass: Chrome's own bounding boxes, the region the filter covers.
    const measure = path.join(scratch, 'measure.html');
    writeFileSync(measure, page(10, 10, parts.map(({body}) => body).join(''),
      '<script>const b=[...document.querySelectorAll("svg>path")].map((p)=>{const r=p.getBBox();return [r.x,r.y,r.width,r.height]});document.body.innerHTML="<pre>@@"+JSON.stringify(b)+"@@</pre>"</script>'));
    const boxes = JSON.parse((await shell(['--dump-dom', `file://${measure}`])).toString().split('@@')[1]!) as number[][];
    if (boxes.length !== parts.length) throw new Error(`Measured ${boxes.length} boxes for ${parts.length} parts.`);
    // Second pass: one sheet, every part on whole pixels, 4 px apart.
    let [x, y, line] = [4, 4, 0];
    const cells: Box[] = parts.map(({scale}, i) => {
      const [bx, by, bw, bh] = boxes[i] as [number, number, number, number];
      const left = Math.floor(bx * scale), top = Math.floor(by * scale);
      const w = Math.ceil((bx + bw) * scale) - left, h = Math.ceil((by + bh) * scale) - top;
      if (x + w + 4 > PAGE) { x = 4; y += line + 4; line = 0; }
      const cell = {x, y, w, h};
      x += w + 4;
      line = Math.max(line, h);
      return cell;
    });
    const height = y + line + 4;
    const origins = parts.map(({scale}, i) => [Math.floor(boxes[i]![0]! * scale), Math.floor(boxes[i]![1]! * scale)] as const);
    const sheet = path.join(scratch, 'sheet.html'), shot = path.join(scratch, 'sheet.png');
    writeFileSync(sheet, page(PAGE, height, parts.map(({scale, body}, i) =>
      `<g transform="translate(${cells[i]!.x - origins[i]![0]} ${cells[i]!.y - origins[i]![1]}) scale(${scale})">${body}</g>`).join('')));
    await shell([`--window-size=${PAGE},${height}`, `--screenshot=${shot}`, `file://${sheet}`]);
    const png = PNG.sync.read(readFileSync(shot));
    if (png.width !== PAGE || png.height !== height) throw new Error(`The sheet came out ${png.width}×${png.height}, not ${PAGE}×${height}.`);
    const manifest: PlateManifest = {back: {}, front: {}};
    rmSync(path.join(projectRoot, 'public/pen-pal/back'), {recursive: true, force: true});
    rmSync(path.join(projectRoot, 'public/pen-pal/front'), {recursive: true, force: true});
    let bytes = 0;
    parts.forEach(({row, key, scale}, i) => {
      const cell = cells[i]!, plate = new PNG({width: cell.w, height: cell.h});
      PNG.bitblt(png, plate, cell.x, cell.y, cell.w, cell.h, 0, 0);
      const file = path.join(projectRoot, 'public', plateFile(row, key));
      mkdirSync(path.dirname(file), {recursive: true});
      const data = PNG.sync.write(plate);
      bytes += data.length;
      writeFileSync(file, data);
      const units = (value: number) => Number((value / scale).toFixed(4));
      manifest[row][key] = {x: units(origins[i]![0]), y: units(origins[i]![1]), w: units(cell.w), h: units(cell.h)};
    });
    writeFileSync(path.join(projectRoot, 'src/backgrounds/pen-pal/plates.json'), `${JSON.stringify(manifest, null, 1)}\n`);
    console.log(`${parts.length} plates (${Object.keys(manifest.back).length} back, ${Object.keys(manifest.front).length} front), ${(bytes / 1024).toFixed(0)} KiB.`);
  } finally {
    rmSync(scratch, {recursive: true, force: true});
  }
};

const flag = process.argv.indexOf('--density');
const density = flag < 0 ? 1 : Number(process.argv[flag + 1]);
if (!Number.isFinite(density) || density <= 0 || density > 4) throw new Error('--density takes a number above 0, up to 4.');
await withRenderSlot(() => bake(density));
