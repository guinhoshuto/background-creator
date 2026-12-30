import assert from 'node:assert/strict';
import {mkdirSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {test} from 'node:test';
import {fileURLToPath} from 'node:url';
import {openSources, readSources} from '../scripts/pack-sources';
import {assetCatalog} from '../src/catalog';

const root = fileURLToPath(new URL('../', import.meta.url));

/** A small project with the shapes the reader follows; `change` rewrites a file and says which compositions' hash moved. */
const project = (t: {after: (fn: () => void) => void}, extra: Record<string, string> = {}) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'sources-'));
  t.after(() => rmSync(dir, {recursive: true, force: true}));
  const files: Record<string, string> = {
    'src/catalog.tsx': `
      import {Star, starSchema} from './backgrounds/Star';
      import type {Kind} from './kinds';
      import {chatEntry} from './overlays/kit';
      import {frameEntry} from './overlays/kit';
      export const backgroundCatalog = {Star: {id: 'Star', component: Star, defaultProps: starSchema.parse({})}} as const satisfies Record<string, unknown>;
      export const overlayCatalog = {Chat: chatEntry, Frame: frameEntry} as const;
      export const assetCatalog = {...backgroundCatalog, ...overlayCatalog};
      export type K = Kind;`,
    'src/kinds.ts': 'export type Kind = 1;',
    'src/backgrounds/Star.tsx': `
      import {useCurrentFrame} from 'remotion';
      import {type Tilt, TILT} from '../shared';
      import points from './points.json';
      /** Turns. */
      export const Star = () => <p>{points[0]} {-TILT}</p>; // the star
      export const starSchema = {parse: (value: Tilt | {}) => value};`,
    'src/backgrounds/points.json': '[1]',
    'src/shared.ts': `import {type Kind} from './kinds';\nimport './effect';\nexport type Tilt = Kind;\nexport const TILT = 12;`,
    'src/effect.ts': 'globalThis.x = 1;',
    'src/overlays/kit/index.ts': `export {chatEntry} from './Chat';\nexport {Frame as frameEntry} from './Frame';\nexport type {Unused} from './Unused';`,
    'src/overlays/kit/Chat.tsx': `import * as lines from './lines';\nexport const chatEntry = {component: lines};`,
    'src/overlays/kit/Frame.tsx': `import type {Unused} from './Unused';\nexport const Frame = {component: (_: Unused) => import('./late')};`,
    'src/overlays/kit/Unused.ts': 'export type Unused = 1;',
    'src/overlays/kit/late.ts': 'export const late = 1;',
    'src/overlays/kit/lines.ts': `export * from './stroke';\nexport type {Unused} from './Unused';`,
    'src/overlays/kit/stroke.ts': 'export const WIDTH = 3;',
    ...extra,
  };
  const write = (file: string, content: string) => {
    mkdirSync(path.dirname(path.join(dir, file)), {recursive: true});
    writeFileSync(path.join(dir, file), content);
  };
  for (const [file, content] of Object.entries(files)) write(file, content);
  const ids = ['Star', 'Chat', 'Frame'];
  const change = (file: string, from: string, to: string) => {
    const before = openSources(dir, ids);
    assert.ok(files[file]!.includes(from), `${file} has no ${from}`);
    write(file, files[file]!.replace(from, to));
    const after = openSources(dir, ids);
    write(file, files[file]!);
    return ids.filter((id) => before(id) !== after(id));
  };
  return {dir, ids, change};
};

test('sources: a composition is its module and what it imports, with types and barrels left out', (t) => {
  const {dir, ids} = project(t);
  const files = Object.fromEntries([...readSources(dir, ids)].map(([id, sources]) => [id, [...sources.keys()]]));
  assert.deepEqual(files, {
    Star: ['src/backgrounds/Star.tsx', 'src/backgrounds/points.json', 'src/effect.ts', 'src/shared.ts'],
    Chat: ['src/overlays/kit/Chat.tsx', 'src/overlays/kit/stroke.ts'],
    Frame: ['src/overlays/kit/Frame.tsx', 'src/overlays/kit/late.ts'],
  });
});

test('sources: a change of code moves the hash of the compositions that use it, and of no other', (t) => {
  const {change} = project(t);
  assert.deepEqual(change('src/shared.ts', 'TILT = 12', 'TILT = 13'), ['Star']);
  assert.deepEqual(change('src/backgrounds/Star.tsx', '{-TILT}', '{+TILT}'), ['Star'], 'a sign alone');
  assert.deepEqual(change('src/backgrounds/points.json', '1', '2'), ['Star']);
  assert.deepEqual(change('src/effect.ts', '1', '2'), ['Star']);
  assert.deepEqual(change('src/overlays/kit/stroke.ts', '3', '4'), ['Chat']);
  assert.deepEqual(change('src/overlays/kit/late.ts', '1', '2'), ['Frame']);
});

test('sources: comments, spacing, types and a barrel\'s other exports leave the hash as it was', (t) => {
  const {change} = project(t);
  assert.deepEqual(change('src/backgrounds/Star.tsx', '/** Turns. */', '/** Turns, slowly. */'), []);
  assert.deepEqual(change('src/backgrounds/Star.tsx', '// the star', '/* a star */'), []);
  assert.deepEqual(change('src/shared.ts', 'TILT = 12', 'TILT\n  =  12'), []);
  assert.deepEqual(change('src/kinds.ts', '1', '2'), []);
  assert.deepEqual(change('src/overlays/kit/index.ts', 'export type', `export {late} from './late';\nexport type`), []);
});

test('sources: an import that is not there and a composition the catalog does not have are refused', (t) => {
  const {dir} = project(t, {'src/overlays/kit/Chat.tsx': `import {gone} from './gone';\nexport const chatEntry = {component: gone};`});
  assert.throws(() => openSources(dir, ['Chat']), /Chat\.tsx imports "\.\/gone", which is not there\.$/);
  assert.throws(() => openSources(dir, ['Nope']), /does not say which module draws Nope/);
  assert.throws(() => openSources(dir, ['Star'])('Frame'), /The sources of Frame were not read\./);
});

test('sources: every composition of the real catalog has its own module among its sources', () => {
  const ids = Object.keys(assetCatalog);
  const sources = readSources(root, ids);
  assert.deepEqual([...sources.keys()], ids);
  for (const [id, files] of sources) assert.ok(files.size > 1, `${id}: ${[...files.keys()].join(', ')}`);
  const of = (id: string) => [...sources.get(id)!.keys()];
  assert.ok(of('ChatLoop').includes('src/overlays/chat/ChatLoop.tsx') && of('ParticleLoop').includes('src/backgrounds/ParticleLoop.tsx'));
  // Through the kit's barrel, each piece reaches its own module and not its siblings'.
  assert.ok(of('CornerStoreSticker').includes('src/overlays/corner-store/CornerStoreSticker.tsx'));
  assert.equal(of('CornerStoreSticker').includes('src/overlays/corner-store/CornerStoreChat.tsx'), false);
});
