import {existsSync, statSync} from 'node:fs';
import {copyFile, mkdir, readFile, readdir, rm, writeFile} from 'node:fs/promises';
import path from 'node:path';
import {parseArgs} from 'node:util';
import {projectRoot} from './export';
import {LISTING_TEXT, ListingError, leftoverFiles, listingCopies, listingFilesLines, parseListing, planListing, renderListingPage, type ListingPlan, type PackInputs, type ShippedZip} from './listing-plan';
import {GENERATOR, generatorCheckouts, newestThumbs} from './listing-thumbs';
import {existingManifestFile, parsePackManifest} from './pack-plan';
import {defaultShipStateFile} from './ship-plan';

const HELP_TEXT = `usage: npm run listing:page -- <pack...> [--name <folder>] [--check]

Builds out/listings/<folder>/ for filling in Etsy by hand: index.html with, per pack, the listing photos
and video (captions <caption>-NN and <caption>-V), title, price, tags and description with copy buttons,
and the guide; plus <pack>/listing.txt and the media it names. npm run clean never deletes out/listings.
It ends with the listing_files line for each pack's product note in the vault.

Each <pack>/ ends with only this run's files: what a previous run left there (an old version's guide or
photo) is removed and named; hidden files, like Finder's .DS_Store, stay. --check names them and fails
when one is a guide or its preview, which the folder would otherwise offer for upload.

  text     listings/<pack>.md (versioned): front matter pack, price, caption; sections ## Title, ## Tags,
           ## Description ({{ZIP_SIZE}} becomes the zip's size) and an optional ## Before publishing
  media    the thumbnail generator's out/<pack>/: NN-<template>.jpg, video.mp4, the guide and its .png, from
           the checkout (main or worktree) whose manifest.json has the newest render; the page says which
  zip      the main checkout's .cache/ship-pack/state.json (ship:pack): link, bytes, version; the guide must be
           <pack>-guide-v<N>.pdf for that version (guide.pdf for a zip shipped before versioning)
  bundle   front matter "bundle: <pack>, <pack>…" (2 to 5 packs already shipped): no zip of its own; its
           digital files are the guides of its packs, each from out/<pack>/, and {{ZIP_SIZE}} is their sum

Every problem is listed at once and nothing is written.

Options:
  --name <folder>    the folder in out/listings/ (default: the pack, when there is one)
  --out <dir>        the folder that holds it (default: out/listings; from a worktree, the main checkout's)
  --thumbs <dir>     read every pack from <dir>/<pack>/ instead of the newest render's checkout
  --generator <dir>  the generator whose checkouts are searched (default: ~/dev/firulas/etsy-thumb-generator)
  --state <file>     ship:pack's state (default: the main checkout's .cache/ship-pack/state.json, from a worktree too)
  --check            runs every check and writes nothing
  -h, --help         shows this help`;

const main = async () => {
  const {values, positionals} = parseArgs({
    args: process.argv.slice(2), allowPositionals: true,
    options: {
      name: {type: 'string'},
      out: {type: 'string', default: path.join(projectRoot, 'out', 'listings')},
      thumbs: {type: 'string'},
      generator: {type: 'string', default: GENERATOR},
      state: {type: 'string', default: defaultShipStateFile(projectRoot)},
      check: {type: 'boolean', default: false},
      help: {type: 'boolean', short: 'h'},
    },
  });
  if (values.help) {console.log(HELP_TEXT); return;}
  if (positionals.length === 0) throw new Error('Name at least one pack: npm run listing:page -- <pack...>. Use --help.');
  const name = values.name ?? (positionals.length === 1 ? positionals[0]! : undefined);
  if (!name) throw new Error(`Several packs share one page: name its folder with --name (e.g. --name ${positionals[0]!.split('-')[0]}).`);
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`--name "${name}": lowercase letters, digits and hyphens only.`);

  const state = existsSync(values.state) ? JSON.parse(await readFile(values.state, 'utf8')) as Record<string, ShippedZip> : {};
  // A /thumb render may run in a worktree of the generator: each pack reads the checkout with its newest render.
  const checkouts = values.thumbs === undefined ? generatorCheckouts(values.generator) : [];
  const media = new Map<string, {folder: string; others: string[]}>();
  const thumbsOf = async (pack: string) => {
    const found = values.thumbs === undefined ? newestThumbs(checkouts, pack) : {folder: path.join(values.thumbs, pack), others: []};
    media.set(pack, found);
    return {thumbFiles: existsSync(found.folder) ? await readdir(found.folder) : [], thumbsLabel: found.folder};
  };
  const packInputs = async (pack: string): Promise<PackInputs> => {
    const manifest = parsePackManifest(JSON.parse(await readFile(existingManifestFile(pack), 'utf8')));
    return {manifestVersion: manifest.version, shipped: state[pack], ...(await thumbsOf(pack))};
  };
  const plans = [];
  const problems: string[] = [];
  for (const pack of positionals) {
    try {
      const file = path.join(projectRoot, 'listings', `${pack}.md`);
      if (!existsSync(file)) throw new ListingError(`listings/${pack}.md does not exist: write the listing text there (format: --help).`);
      const listing = parseListing(await readFile(file, 'utf8'), `listings/${pack}.md`);
      // A bundle has no manifest or zip of its own: each pack it sells brings its own.
      const inputs = listing.bundle.length === 0 ? await packInputs(pack) : {
        manifestVersion: undefined, shipped: undefined, ...(await thumbsOf(pack)),
        members: Object.fromEntries(await Promise.all(listing.bundle.map(async (id) => [id, await packInputs(id)] as const))),
      };
      plans.push(planListing(listing, inputs));
    } catch (error) {
      problems.push(error instanceof Error ? error.message : String(error));
    }
  }
  if (problems.length > 0) throw new ListingError(problems.join('\n'));

  const out = path.resolve(values.out, name);
  const inRepo = (file: string) => !path.relative(projectRoot, file).startsWith('..') && !path.isAbsolute(path.relative(projectRoot, file));
  const shown = (file: string) => (inRepo(file) ? path.relative(projectRoot, file) : file);
  // What a previous run left in a pack folder (BGC-48): a run removes it, --check refuses a guide among it.
  const leftovers = async (plan: ListingPlan) => {
    const folder = path.join(out, plan.listing.pack);
    return leftoverFiles(plan, existsSync(folder) ? await readdir(folder) : []);
  };
  for (const plan of plans) {
    console.log(`${plan.listing.pack}: ${plan.photos.length} photos, video, ${plan.files.map((file) => file.guide).join(', ')}, ${plan.listing.title.length}-character title, ${plan.listing.tags.length} tags`);
  }
  for (const [pack, {folder, others}] of media) {
    console.log(`${pack} media: ${folder}${others.length > 0 ? ` (the newest render; older in ${others.join(', ')})` : ''}`);
  }
  if (values.check) {
    const stale: string[] = [];
    for (const plan of plans) {
      const {files, guides} = await leftovers(plan);
      const folder = shown(path.join(out, plan.listing.pack));
      if (files.length > 0) console.log(`${plan.listing.pack}: a run would remove ${files.join(', ')}, left in ${folder}/ by a previous run`);
      if (guides.length > 0) {
        stale.push(`${folder}/ holds ${guides.join(', ')}, which this listing does not ship (it ships ${plan.files.map((file) => file.guide).join(', ')}): run without --check, which removes ${guides.length > 1 ? 'them' : 'it'}, before uploading from that folder`);
      }
    }
    if (stale.length > 0) throw new ListingError(stale.join('\n'));
    console.log(`All checks passed. Would write ${shown(out)}/index.html.`);
    return;
  }
  for (const plan of plans) {
    const folder = path.join(out, plan.listing.pack);
    await mkdir(folder, {recursive: true});
    for (const {from, file} of listingCopies(plan)) await copyFile(path.join(media.get(from)!.folder, file), path.join(folder, file));
    await writeFile(path.join(folder, LISTING_TEXT), plan.text);
    for (const file of (await leftovers(plan)).files) {
      await rm(path.join(folder, file), {recursive: true, force: true});
      console.log(`${plan.listing.pack}: removed ${file}, left by a previous run`);
    }
  }
  const title = plans.length === 1 ? `${name} · Etsy listing` : `${name} · Etsy listings`;
  await writeFile(path.join(out, 'index.html'), renderListingPage(title, plans));
  console.log(path.join(out, 'index.html'));
  // A worktree's .git is a file; the main checkout's is a folder. --out may already point at the main checkout.
  const inWorktree = statSync(path.join(projectRoot, '.git')).isFile() && inRepo(out);
  for (const line of listingFilesLines(out, plans.map((plan) => plan.listing.pack), inWorktree)) console.log(line);
};

main().catch((error: unknown) => {
  if (error instanceof ListingError) console.error(`${error.message}\nNothing was written.`);
  else console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
