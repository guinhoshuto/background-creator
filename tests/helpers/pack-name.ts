import type {ComponentType} from 'react';
import type {PackManifest, PlannedFile} from '../../scripts/pack-plan';
import {frameMarkup} from '../../scripts/static-markup';
import {getAsset} from '../../src/catalog';
import type {AssetKind} from '../../src/kinds';
import {pathPoints} from './ink';

/**
 * The name of a pack stays on the cover, the listing, the guide and the file names, and never in the art that goes on
 * air: the stream is the buyer's (owner, 2026-12-29). This reads the text each piece of a pack draws and looks for the
 * name in it. The text comes from the static markup:
 *   - every text node (SVG <text>, HTML), an element per letter included;
 *   - `data-text` on an element whose lettering is outlined: a font's outlines are a <path>, with no text to read. The
 *     first pack this rule came from drew its name that way, so an outlined word without `data-text` fails too.
 * A canvas, a WebGL shader and an image cannot be read; the pieces that use them are reported, never passed in silence.
 */

/** A text that holds the pack's name in another sense: the text as the piece draws it, and why it stays. */
export type PackNameException = {text: string; reason: string};

/** Letters and digits only, lowercase, without accents: "Tape-Club", "TAPE  CLUB" and "tapeclub" are one name. */
const squeeze = (text: string) => text.normalize('NFKD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** The names a pack goes by: its id (less the kind's `-vertical`) and its product folder, the name the store uses. */
export const packNames = ({name, archiveFolder}: Pick<PackManifest, 'name' | 'archiveFolder'>): string[] =>
  [...new Set([name.replace(/-vertical$/, ''), ...(archiveFolder === undefined ? [] : [archiveFolder])].map(squeeze))];

/** Whether a closed outline turns both ways: most letters do, a tile, a disc and a petal do not. */
const turnsBothWays = (points: readonly [number, number][], scale: number) => {
  const corners = points.filter(([x, y], i) => i === 0 || Math.hypot(x - points[i - 1]![0], y - points[i - 1]![1]) > scale * 1e-4);
  let left = false, right = false;
  for (let i = 0; i < corners.length; i++) {
    const [[ax, ay], [bx, by], [cx, cy]] = [corners[i]!, corners[(i + 1) % corners.length]!, corners[(i + 2) % corners.length]!];
    const cross = ((bx - ax) * (cy - by) - (by - ay) * (cx - bx)) / (Math.hypot(bx - ax, by - ay) * Math.hypot(cx - bx, cy - by) || 1);
    left ||= cross > 0.05;
    right ||= cross < -0.05;
  }
  return left && right;
};

/**
 * Over the tallest letter's height: how far a round letter may pass the baseline, how short a lowercase one may be and
 * how far two may overlap. The outlined words of Tape Club and Sun Survey stay under 2% off the baseline; the fronds of
 * the horizon palm, cut on one line like letters, overlap by 11% and more.
 */
const OVERSHOOT = 0.04;
const X_HEIGHT = 0.55;
const KERNING = 0.05;
const words = new Map<string, boolean>();

/**
 * Whether a path is a word in outlines: three or more different closed shapes that turn both ways, side by side on one
 * baseline. It catches a word exported from a font as one path; two letters, or a path per letter, it does not.
 */
export const isOutlinedWord = (d: string): boolean => {
  const known = words.get(d);
  if (known !== undefined) return known;
  const closed = (d.match(/[^Zz]+[Zz]/g) ?? []).length;
  const letters = closed < 3 ? [] : pathPoints(d).flatMap((points) => {
    const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
    const [left, right, top, bottom] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const height = bottom - top;
    return height > 0 && turnsBothWays(points, height) ? [{left, right, bottom, height, corners: points.length}] : [];
  });
  const found = letters.some((tallest) => {
    const row = letters
      .filter(({bottom, height}) => Math.abs(bottom - tallest.bottom) <= OVERSHOOT * tallest.height
        && height >= X_HEIGHT * tallest.height && height <= (1 + 2 * OVERSHOOT) * tallest.height)
      .sort((a, b) => a.left - b.left);
    const apart: typeof row = [];
    for (const letter of row) if (apart.length === 0 || letter.left >= apart.at(-1)!.right - KERNING * tallest.height) apart.push(letter);
    return new Set(apart.map(({left, right, corners}) => `${((right - left) / tallest.height).toFixed(1)} ${corners}`)).size >= 3;
  });
  words.set(d, found);
  return found;
};

const TOKEN = /<(\/?)([a-zA-Z][\w:-]*)((?:[^"'>]+|"[^"]*"|'[^']*')*)>|([^<]+)/g;
const NOT_DRAWN = new Set(['style', 'script', 'title', 'desc', 'metadata']);
const VOID = new Set(['img', 'br', 'hr', 'input', 'source', 'link', 'meta']);
const UNREADABLE = new Set(['canvas', 'img', 'image', 'video']);
const NAMED: Readonly<Record<string, string>> = {amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: ' '};
const decode = (text: string) => text.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (whole, hex?: string, decimal?: string, name?: string) =>
  (name ? NAMED[name] ?? whole : String.fromCodePoint(hex ? parseInt(hex, 16) : Number(decimal))));

export type DrawnText = {
  /** What the markup says, in its own order. */
  texts: string[];
  /** The outlined words with no `data-text` on them nor around them. */
  undeclared: string[];
  /** The elements whose picture the markup does not hold (canvas, img, image, video). */
  unreadable: string[];
};

/** The text a piece's static markup draws. */
export const drawnText = (markup: string): DrawnText => {
  const drawn: DrawnText = {texts: [], undeclared: [], unreadable: []};
  const open: {tag: string; hidden: boolean; declared: boolean}[] = [];
  for (const [, closing, name, attributes = '', text] of markup.matchAll(TOKEN)) {
    const parent = open.at(-1);
    if (text !== undefined) {
      if (!parent?.hidden && text.trim() !== '') drawn.texts.push(decode(text).trim());
      continue;
    }
    if (closing) {
      open.pop();
      continue;
    }
    const tag = name!.toLowerCase();
    const said = decode(/(?:^|\s)data-text=(?:"([^"]*)"|'([^']*)')/.exec(attributes)?.slice(1).find((value) => value !== undefined) ?? '').trim();
    const declared = said !== '' || (parent?.declared ?? false);
    if (said !== '') drawn.texts.push(said);
    if (UNREADABLE.has(tag)) drawn.unreadable.push(tag);
    if (tag === 'path' && !declared) {
      const d = /(?:^|\s)d=(?:"([^"]*)"|'([^']*)')/.exec(attributes)?.slice(1).find((value) => value !== undefined);
      if (d !== undefined && isOutlinedWord(d)) drawn.undeclared.push(d);
    }
    if (!attributes.endsWith('/') && !VOID.has(tag)) open.push({tag, hidden: (parent?.hidden ?? false) || NOT_DRAWN.has(tag), declared});
  }
  return drawn;
};

/**
 * The texts that spell one of `names`, as the piece draws them, or null: the name is looked for across texts, so one
 * written a letter or a word at a time is found. A listed exception never counts, nor joins the texts around it.
 */
export const nameIn = (texts: readonly string[], names: readonly string[], exceptions: readonly PackNameException[] = []): string | null => {
  const allowed = new Set(exceptions.map(({text}) => squeeze(text)));
  let line = '';
  const owner: number[] = [];
  texts.forEach((text, index) => {
    const word = squeeze(text);
    for (const letter of allowed.has(word) ? '|' : word) {
      line += letter;
      owner.push(...Array.from(letter, () => index));
    }
  });
  for (const name of names) {
    const at = name === '' ? -1 : line.indexOf(name);
    if (at >= 0) return texts.slice(owner[at]!, owner[at + name.length - 1]! + 1).join(' ');
  }
  return null;
};

/** Frames a moving piece is read at, evenly over its loop: text may come in after frame 0 (an alert's play). */
const SAMPLES = 8;
/** The frames of a piece that reach the buyer: its still's, and the samples of its loop when it also ships as video. */
const framesOf = (files: readonly PlannedFile[]) => [...new Set(files.flatMap(({format, frame = 0, frames}) =>
  (format === 'png' ? [frame] : Array.from({length: SAMPLES}, (_, i) => Math.floor((i * frames) / SAMPLES)))))];

const markupOf = ({composition, exportProps, canvas, fps, frames}: PlannedFile, frame: number) => frameMarkup({
  component: getAsset(composition).component as ComponentType<Record<string, unknown>>,
  props: exportProps, frame, width: canvas.width, height: canvas.height, fps, durationInFrames: frames,
});

/** The pieces of a plan (masks aside, they draw a shape), each with its files: one per name, whatever the formats. */
const piecesOf = (plan: readonly PlannedFile[]): Map<string, PlannedFile[]> => {
  const pieces = new Map<string, PlannedFile[]>();
  for (const file of plan) {
    if (file.role === 'mask') continue;
    const piece = file.output.split('/').at(-1)!.replace(/\.[a-z0-9]+$/, '');
    pieces.set(piece, [...(pieces.get(piece) ?? []), file]);
  }
  return pieces;
};

/** What is wrong with a pack's exceptions: one that does not hold the name allows nothing, one without a reason explains nothing. */
const exceptionProblems = (names: readonly string[], exceptions: readonly PackNameException[]) => exceptions.flatMap(({text, reason}) => [
  ...(names.some((name) => squeeze(text).includes(name)) ? [] : [`the exception "${text}" does not hold the pack's name`]),
  ...(reason.trim() === '' ? [`the exception "${text}" gives no reason`] : []),
]);

/** What is wrong with the pieces of `kind` in a plan (one line per piece, with the text), and what could not be read. */
export const packNameProblems = (
  plan: readonly PlannedFile[], kind: AssetKind, names: readonly string[], exceptions: readonly PackNameException[] = [],
  draw: (file: PlannedFile, frame: number) => string = markupOf,
): {problems: string[]; unread: string[]} => {
  const problems = exceptionProblems(names, exceptions);
  const unread = new Set<string>();
  for (const [piece, files] of piecesOf(plan.filter((file) => file.kind === kind))) {
    for (const frame of framesOf(files)) {
      const {texts, undeclared, unreadable} = drawnText(draw(files[0]!, frame));
      for (const tag of unreadable) unread.add(`${piece} (<${tag}>)`);
      const spelled = nameIn(texts, names, exceptions);
      if (spelled !== null) problems.push(`${piece}, frame ${frame}, draws the pack's name: "${spelled}"`);
      else if (undeclared.length > 0) {
        problems.push(`${piece}, frame ${frame}, draws an outlined word that does not say what it reads: put data-text="<the word>" on its element (path ${undeclared[0]!.slice(0, 40)}…)`);
      } else continue;
      break;
    }
  }
  return {problems, unread: [...unread]};
};
