import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync} from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {after, describe, test, type TestContext} from 'node:test';
import {setTimeout as sleep} from 'node:timers/promises';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {formatSearch, httpWith, searchFailed, searchReferences, type Http} from '../scripts/reference-plan';
import {BlockedError, HttpError, PAUSE_MS, inTurn} from '../scripts/reference-turn';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const scratch = mkdtempSync(path.join(os.tmpdir(), 'reference-turn-'));
after(() => rmSync(scratch, {recursive: true, force: true}));
let folders = 0;
const newDir = () => {
  const dir = path.join(scratch, String(++folders));
  mkdirSync(dir);
  return dir;
};

const COMMONS = 'https://commons.wikimedia.org/w/api.php?q';
const OPENVERSE = 'https://api.openverse.org/v1/images/?q';
const HOUR_MS = 3_600_000;
/** What a timer may be early by. */
const TOLERANCE_MS = 20;

type Answer = {status?: number; headers?: Record<string, string>; json?: unknown; ms?: number};
const BLOCK: Answer = {status: 429, headers: {'retry-after': '3600'}};
const BUSY: Answer = {json: {error: {code: 'cirrussearch-too-busy-error', info: 'Search is currently too busy. Please try again later.'}}};
const ON_COMMONS: Answer = {json: {query: {pages: {1: {title: 'File:Synthetic.jpg', index: 1, imageinfo: [{
  width: 100, height: 100, thumburl: 'https://upload.wikimedia.org/synthetic.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:Synthetic.jpg',
  extmetadata: {LicenseShortName: {value: 'CC BY 4.0'}, Artist: {value: 'Synthetic Artist'}},
}]}}}}};
const ON_OPENVERSE: Answer = {json: {results: [{id: 'synthetic-id', title: 'Synthetic', license: 'by', foreign_landing_url: 'https://photos.example/1', url: 'https://photos.example/1.jpg'}]}};
const IMAGE: Answer = {headers: {'content-type': 'image/jpeg'}, json: 'bytes'};

// Loaded before the CLI: a fetch that answers from ANSWERS (the last answer of a host repeats) and logs each request, a
// clock moved by SHIFT_MS, and the waits of 5 s or more logged and cut short.
const PRELOAD = path.join(scratch, 'preload.mjs');
writeFileSync(PRELOAD, `
import {appendFileSync} from 'node:fs';
const {ANSWERS, LOG, SHIFT_MS = '0'} = process.env;
const now = Date.now.bind(Date), timer = globalThis.setTimeout, answers = JSON.parse(ANSWERS);
const log = (event) => appendFileSync(LOG, JSON.stringify({pid: process.pid, at: now(), ...event}) + '\\n');
Date.now = () => now() + Number(SHIFT_MS);
globalThis.setTimeout = (run, ms, ...rest) => ms >= 5000 ? (log({event: 'wait', ms}), timer(run, 1, ...rest)) : timer(run, ms, ...rest);
globalThis.fetch = async (url) => {
  const {hostname: host} = new URL(url);
  log({event: 'start', host});
  const list = answers[host];
  if (!list) throw new Error('no answer planned for ' + url);
  const {status = 200, headers, json = {}, ms = 0} = list.length > 1 ? list.shift() : list[0];
  await new Promise((resolve) => timer(resolve, ms));
  log({event: 'end', host});
  return Response.json(json, {status, statusText: status === 429 ? 'Too Many Requests' : 'OK', headers});
};
`);

type Logged = {pid: number; at: number; event: 'start' | 'end' | 'wait'; host?: string; ms?: number};
/** One `npm run reference` in a process of its own, without network. */
const start = (args: string[], {dir, answers, shiftMs = 0}: {dir: string; answers: Record<string, Answer[]>; shiftMs?: number}) => {
  const log = path.join(scratch, `log-${++folders}`);
  writeFileSync(log, '');
  const child = spawn(process.execPath, ['--import', 'tsx', '--import', pathToFileURL(PRELOAD).href, 'scripts/reference-search.ts', ...args], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    env: {...process.env, TZ: 'UTC', REFERENCE_CACHE_DIR: dir, ANSWERS: JSON.stringify(answers), LOG: log, SHIFT_MS: String(shiftMs)},
  });
  let output = '';
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  const logged = () => readFileSync(log, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line) as Logged);
  const done = new Promise<{code: number | null; output: string; hosts: string[]; waits: number[]; logged: Logged[]}>((resolve) => {
    child.on('close', (code) => resolve({
      code, output, logged: logged(),
      hosts: logged().filter(({event}) => event === 'start').map(({host}) => host!),
      waits: logged().filter(({event}) => event === 'wait').map(({ms}) => ms!),
    }));
  });
  return {child, done, logged};
};
const run = (...args: Parameters<typeof start>) => start(...args).done;

/** The end of the block a message gives, in ms. */
const endIn = (text: string) => {
  const match = /until (\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) UTC/.exec(text);
  assert.ok(match, `no end of the block in: ${text}`);
  return Date.parse(`${match[1]}T${match[2]}Z`);
};
const assertOneAtATime = (events: readonly Logged[]) => {
  const ordered = events.filter(({event}) => event !== 'wait').sort((a, b) => a.at - b.at);
  for (let index = 0; index < ordered.length; index += 2) {
    const [first, last, next] = ordered.slice(index, index + 3);
    assert.deepEqual([first.event, last?.event, last?.pid], ['start', 'end', first.pid], 'two requests overlap');
    if (next) assert.ok(next.at - last.at >= PAUSE_MS - TOLERANCE_MS, `only ${next.at - last.at} ms between two requests`);
  }
};

describe('npm run reference, across processes', {concurrency: 3}, () => {
  test('a 429 with a retry-after is remembered by the next processes until it ends', async () => {
    const dir = newDir();
    const answers = {'api.openverse.org': [BLOCK], 'commons.wikimedia.org': [ON_COMMONS]};
    const before = Date.now();
    const first = await run(['search', 'galaxy', '--source', 'openverse'], {dir, answers});
    assert.deepEqual([first.code, first.hosts], [1, ['api.openverse.org']], first.output);
    const end = endIn(first.output);
    assert.ok(end >= before + HOUR_MS - 1000 && end <= Date.now() + HOUR_MS, `the block ends at ${new Date(end).toISOString()}`);
    assert.deepEqual(readdirSync(dir).sort(), ['blocks.json', 'turn.lock']);

    const open = {...answers, 'api.openverse.org': [ON_OPENVERSE]};
    const [alone, both] = await Promise.all([
      run(['search', 'galaxy', '--source', 'openverse'], {dir, answers: open}),
      run(['search', 'galaxy', '--source', 'both'], {dir, answers: open}),
    ]);
    assert.deepEqual([alone.code, alone.hosts], [1, []], alone.output);
    assert.equal(endIn(alone.output), end);
    assert.doesNotMatch(alone.output, /Run this query again/);
    assert.deepEqual([both.code, both.hosts], [0, ['commons.wikimedia.org']], both.output);
    assert.equal(endIn(both.output), end);
    assert.match(both.output, /File:Synthetic\.jpg/);

    const later = await run(['search', 'galaxy', '--source', 'openverse'], {dir, answers: open, shiftMs: HOUR_MS + 60_000});
    assert.deepEqual([later.code, later.hosts], [0, ['api.openverse.org']], later.output);
    assert.match(later.output, /synthetic-id/);
  });

  test('two processes started together send their requests one after the other', async () => {
    const dir = newDir();
    const answers = {'commons.wikimedia.org': [{...ON_COMMONS, ms: 400}]};
    const runs = await Promise.all([1, 2].map(() => run(['search', 'galaxy', 'nebula', '--source', 'commons'], {dir, answers})));
    for (const {code, output} of runs) assert.equal(code, 0, output);
    const events = runs.flatMap(({logged}) => logged);
    assert.equal(events.length, 8);
    assertOneAtATime(events);
  });

  test('a process killed in the middle of its request leaves the turn free', async () => {
    const dir = newDir();
    const args = ['search', 'galaxy', '--source', 'commons'];
    const stuck = start(args, {dir, answers: {'commons.wikimedia.org': [{...ON_COMMONS, ms: 60_000}]}});
    while (stuck.logged().length === 0) await sleep(50);
    stuck.child.kill('SIGKILL');
    await stuck.done;
    const next = await run(args, {dir, answers: {'commons.wikimedia.org': [ON_COMMONS]}});
    assert.deepEqual([next.code, next.hosts.length], [0, 1], next.output);
  });

  test('a Commons too busy to answer is asked again, and one answer is enough', async () => {
    const {code, output, hosts, waits} = await run(['search', 'galaxy', '--source', 'commons'], {dir: newDir(), answers: {'commons.wikimedia.org': [BUSY, ON_COMMONS]}});
    assert.deepEqual([code, hosts.length, waits], [0, 2, [5_000]], output);
    assert.match(output, /File:Synthetic\.jpg/);
    assert.doesNotMatch(output, /not answered/);
  });

  test('a Commons always too busy fails after three more tries, and the next query gets one', async () => {
    const {code, output, hosts, waits} = await run(['search', 'galaxy', 'nebula', '--source', 'commons'], {dir: newDir(), answers: {'commons.wikimedia.org': [BUSY]}});
    assert.deepEqual([code, hosts.length, waits], [1, 5, [5_000, 15_000, 30_000]], output);
    assert.match(output, /^Commons is too busy: asking again in 15 s\.$/m);
    assert.equal(output.match(/not answered: .*too busy.*Run this query again\./g)?.length, 2);
  });

  test('a run tries again after a query that was answered', async () => {
    const {code, output, hosts} = await run(['search', 'galaxy', 'nebula', 'comet', '--source', 'commons'], {dir: newDir(), answers: {'commons.wikimedia.org': [BUSY, BUSY, BUSY, ON_COMMONS, ON_COMMONS, BUSY, ON_COMMONS]}});
    assert.deepEqual([code, hosts.length], [0, 7], output);
  });

  test('a 429 in the place of a second try is not asked again', async () => {
    const {code, output, hosts} = await run(['search', 'galaxy', '--source', 'commons'], {dir: newDir(), answers: {'commons.wikimedia.org': [BUSY, {status: 429}, ON_COMMONS]}});
    assert.deepEqual([code, hosts.length], [1, 2], output);
    assert.match(output, /^429 Too Many Requests from/m);
  });

  test('a 429 without a retry-after stops the run and is not remembered', async () => {
    const dir = newDir();
    const {code, output, hosts} = await run(['search', 'galaxy', 'nebula', '--source', 'openverse'], {dir, answers: {'api.openverse.org': [{status: 429}]}});
    assert.deepEqual([code, hosts.length], [1, 1], output);
    assert.match(output, /^429 Too Many Requests from/m);
    assert.deepEqual(readdirSync(dir), ['turn.lock']);
  });

  test('fetch refuses the items of a blocked service and brings the others, with their record', async () => {
    const dir = newDir();
    const list = path.join(dir, 'list.json');
    writeFileSync(list, JSON.stringify([{name: 'one', openverse: 'a'}, {name: 'two', openverse: 'b'}, {name: 'three', commons: 'File:Synthetic.jpg'}]));
    const {code, output, hosts} = await run(['fetch', list, '--out', path.join(dir, 'refs')], {
      dir: path.join(dir, 'cache'), answers: {'api.openverse.org': [BLOCK], 'commons.wikimedia.org': [BUSY, ON_COMMONS], 'upload.wikimedia.org': [IMAGE]},
    });
    assert.deepEqual([code, hosts], [1, ['api.openverse.org', 'commons.wikimedia.org', 'commons.wikimedia.org', 'upload.wikimedia.org']], output);
    for (const name of ['one', 'two']) assert.match(output, new RegExp(`refused ${name}: Openverse refuses this machine until `));
    assert.ok(existsSync(path.join(dir, 'refs', 'three.jpg')));
    const sources = JSON.parse(readFileSync(path.join(dir, 'refs', 'sources.json'), 'utf8')) as Array<{name: string}>;
    assert.deepEqual(sources.map(({name}) => name), ['three']);
  });

  test('an error that is not a block stops a fetch', async () => {
    const dir = newDir();
    const list = path.join(dir, 'list.json');
    writeFileSync(list, JSON.stringify([{name: 'one', openverse: 'a'}, {name: 'two', commons: 'File:Synthetic.jpg'}]));
    const {code, output, hosts} = await run(['fetch', list, '--out', path.join(dir, 'refs')], {
      dir: path.join(dir, 'cache'), answers: {'api.openverse.org': [{status: 429}], 'commons.wikimedia.org': [ON_COMMONS], 'upload.wikimedia.org': [IMAGE]},
    });
    assert.deepEqual([code, hosts], [1, ['api.openverse.org']], output);
    assert.match(output, /^429 Too Many Requests from/m);
  });
});

/** Requests in this process; each inTurn opens the lock by itself, so two of them exclude each other as two processes do. */
const fakeHttp = (planned: Answer | ((url: string) => Answer)) => {
  const sent: Logged[] = [];
  const http = httpWith((async (url: string) => {
    const pid = sent.length;
    const answer = typeof planned === 'function' ? planned(url) : planned;
    sent.push({pid, at: Date.now(), event: 'start', host: new URL(url).hostname});
    await sleep(answer.ms ?? 0);
    sent.push({pid, at: Date.now(), event: 'end'});
    return Response.json(answer.json ?? {}, {status: answer.status, headers: answer.headers});
  }) as typeof fetch);
  return {http, sent};
};

describe('the turn and the block', {concurrency: true}, () => {
  test('two holders never overlap and keep the pause between them', async () => {
    const dir = newDir();
    const {http, sent} = fakeHttp({ms: 250});
    await Promise.all([inTurn(http, dir).getJson(COMMONS), inTurn(http, dir).getBytes('https://photos.example/1.jpg')]);
    assert.equal(sent.length, 4);
    assertOneAtATime(sent);
  });

  test('the pause also follows a request that failed', async () => {
    const {http, sent} = fakeHttp((url) => url === OPENVERSE ? BLOCK : ON_COMMONS);
    const turn = inTurn(http, newDir());
    await assert.rejects(turn.getJson(OPENVERSE), BlockedError);
    await turn.getJson(COMMONS);
    assert.equal(sent.length, 4);
    assertOneAtATime(sent);
  });

  test('whoever waited while another got the 429 sends nothing', async () => {
    const dir = newDir();
    const {http, sent} = fakeHttp({...BLOCK, ms: 250});
    const results = await Promise.allSettled([inTurn(http, dir).getJson(OPENVERSE), inTurn(http, dir).getJson(OPENVERSE)]);
    for (const result of results) assert.ok(result.status === 'rejected' && result.reason instanceof BlockedError, String(result));
    assert.equal(sent.filter(({event}) => event === 'start').length, 1);
  });

  test('a retry-after may be an HTTP date', async () => {
    const date = new Date(Date.now() + HOUR_MS).toUTCString();
    const error = await inTurn(fakeHttp({status: 429, headers: {'retry-after': date}}).http, newDir()).getJson(OPENVERSE).catch((reason: unknown) => reason);
    assert.ok(error instanceof BlockedError, String(error));
    assert.equal(Date.parse(error.until), Date.parse(date));
  });

  test('a retry-after that is neither seconds nor an HTTP date is no block', async () => {
    const dir = newDir();
    for (const value of ['3600.5', '-5', 'soon']) {
      await assert.rejects(inTurn(fakeHttp({status: 429, headers: {'retry-after': value}}).http, dir).getJson(OPENVERSE), HttpError, value);
    }
    assert.deepEqual(readdirSync(dir), ['turn.lock']);
  });

  test('only a 429 of a service blocks it, and only that service', async () => {
    const dir = newDir();
    const refusal = (url: string, answer: Answer) => inTurn(fakeHttp(answer).http, dir).getBytes(url).catch((reason: unknown) => reason);
    assert.ok(await refusal('https://photos.example/1.jpg', BLOCK) instanceof HttpError, 'the site of an image is not Openverse');
    assert.ok(await refusal(OPENVERSE, {...BLOCK, status: 503}) instanceof HttpError, 'a 503 is not a block');
    assert.deepEqual(readdirSync(dir), ['turn.lock']);
    // The Commons downloads come from another host of the same service; its block and Openverse's live side by side.
    assert.ok(await refusal('https://upload.wikimedia.org/1.jpg', BLOCK) instanceof BlockedError);
    assert.deepEqual(await inTurn(fakeHttp(ON_OPENVERSE).http, dir).getJson(OPENVERSE), ON_OPENVERSE.json);
    assert.ok(await refusal(OPENVERSE, BLOCK) instanceof BlockedError);
    const {http, sent} = fakeHttp(ON_COMMONS);
    await assert.rejects(inTurn(http, dir).getJson(COMMONS), /^Error: Commons refuses this machine until /);
    assert.equal(sent.length, 0);
  });

  test('an unreadable record blocks nothing, and a clock set back does not stretch the pause', async () => {
    const dir = newDir();
    writeFileSync(path.join(dir, 'blocks.json'), '{"openverse": "20');
    writeFileSync(path.join(dir, 'turn.lock'), String(Date.now() + 4 * PAUSE_MS));
    const before = Date.now();
    assert.deepEqual(await inTurn(fakeHttp(ON_OPENVERSE).http, dir).getJson(OPENVERSE), ON_OPENVERSE.json);
    assert.ok(Date.now() - before < PAUSE_MS * 3);
  });

  test('a run spaces its own requests, but not the ones a block stopped, and asks no other Commons error again', async () => {
    const pauses: number[] = [];
    let asked = 0;
    const http: Http = {
      getJson: async (url) => {
        if (url.startsWith('https://api.openverse.org/')) throw new BlockedError('openverse', Date.now() + HOUR_MS);
        asked++;
        return {error: {code: 'ratelimited', info: 'Too many requests.'}};
      },
      getBytes: async () => assert.fail('a search downloads nothing'),
    };
    const options = {limit: 8, width: 1600, licenses: ['by'] as const};
    const pause = async (ms: number) => { pauses.push(ms); };
    await searchReferences(['a', 'b', 'c'], {...options, sources: ['openverse']}, http, pause);
    assert.deepEqual(pauses, []);
    const results = await searchReferences(['a', 'b'], {...options, sources: ['commons']}, http, pause);
    assert.deepEqual([asked, pauses], [2, [PAUSE_MS]]);
    assert.match(formatSearch(results, ['by']), /Too many requests\. Run this query again\./);
  });
});

test('a search fails for a query no service answered, never for a block beside an answer', () => {
  const result = (query: string, source: 'commons' | 'openverse', rest: {error?: string; blockedUntil?: string} = {}) => ({query, source, kept: [], dropped: [], ...rest});
  const blocked = {error: 'blocked', blockedUntil: '2027-01-02T12:00:00.000Z'};
  assert.equal(searchFailed([result('a', 'commons'), result('a', 'openverse', blocked)]), false);
  assert.equal(searchFailed([result('a', 'commons', blocked), result('a', 'openverse', blocked)]), true);
  assert.equal(searchFailed([result('a', 'commons'), result('a', 'openverse', blocked), result('b', 'commons', blocked), result('b', 'openverse', blocked)]), true);
  assert.equal(searchFailed([result('a', 'commons', {error: 'busy'}), result('a', 'openverse')]), true);
});

test('the end of a block has two digits at every hour', () => {
  for (let hour = 0; hour < 24; hour++) {
    const {message} = new BlockedError('openverse', Date.parse('2027-01-02T00:05:06Z') + hour * HOUR_MS);
    assert.match(message, /until 2027-01-0\d \d\d:\d\d:06 /);
  }
});

/** What the run says on stderr. Node prints its own warnings, "(node:<pid>) …", through the same console.error. */
const messagesOf = (t: TestContext) => {
  const {mock} = t.mock.method(console, 'error', () => {});
  return () => mock.calls.map(({arguments: [message]}) => String(message)).filter((message) => !message.startsWith('(node:'));
};

test('a block that cannot be written down is still the answer', async (t) => {
  const messages = messagesOf(t);
  const dir = newDir();
  mkdirSync(path.join(dir, 'blocks.json'));
  await assert.rejects(inTurn(fakeHttp(BLOCK).http, dir).getJson(OPENVERSE), BlockedError);
  assert.equal(messages().length, 1);
  assert.match(messages()[0], /^Could not keep the block for the other sessions: /);
});

test('a turn that does not come is said once, and then given up', async (t) => {
  const messages = messagesOf(t);
  const dir = newDir();
  const {http, sent} = fakeHttp({ms: 1_500});
  const holder = inTurn(http, dir).getJson(COMMONS);
  while (sent.length === 0) await sleep(10);
  await assert.rejects(inTurn(http, dir, {noticeMs: 200, limitMs: 700}).getJson(COMMONS), /No turn to ask .*turn\.lock names it/);
  await holder;
  assert.deepEqual(messages(), ['Waiting for the request of another session to end.']);
  assert.equal(sent.length, 2);
});

test('outside macOS the turn is refused, for the lock would not lock', async () => {
  const real = Object.getOwnPropertyDescriptor(process, 'platform')!;
  const {http, sent} = fakeHttp({});
  Object.defineProperty(process, 'platform', {...real, value: 'linux'});
  try {
    await assert.rejects(inTurn(http, newDir()).getJson(COMMONS), /run it on macOS/);
  } finally {
    Object.defineProperty(process, 'platform', real);
  }
  assert.equal(sent.length, 0);
});
