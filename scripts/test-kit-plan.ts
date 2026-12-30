// The plan of npm run test:kit: which harness files of one ornament set run, with which narrowing (BGC-15), and the
// check that no piece of the kit's pack draws the pack's name (BGC-67).
import {ORNAMENT_SET_IDS} from '../src/overlays/shared';
import {KIT_SETS, isNameChecked, kitThemeOf, type DressedKit} from '../tests/helpers/themes';

/** Reads the text every piece of a pack draws; PACK_NAME_ONLY narrows it to one pack. */
export const NAME_TEST = 'tests/pack-name-kits.test.ts';

export const TEST_KIT_HELP = `Usage: npm run test:kit -- <set|pack> [--kind chat|block|border] [--radii 0,16] [--sizes 48] [--sparse]

Looks for the pack's name in the text each of its pieces draws (${NAME_TEST}): the name never goes on air.
A pack on sale before that rule is left out. A pack without an ornament set takes this check alone, by its name.
Runs the ornament harness of one set (tests/ornaments-harness-<set>*.test.ts) in seconds while you work on it:
  --kind <kind>    only that kind's tests (chat, block or border)
  --radii <list>   the border radii to check (default 0,16,200)
  --sizes <list>   the ornamentSize values to check (default 48 and the schema's extremes)
  --sparse         only the sample frames, not every frame and half frame
Sets: ${ORNAMENT_SET_IDS.join(', ')}.
A narrowed run is not the suite: before a merge, npm test runs the whole harness.`;

const KINDS = ['chat', 'block', 'border'] as const;
const LIST = /^\d+(\.\d+)?(,\d+(\.\d+)?)*$/;

export type TestKitPlan = {files: string[]; env: Record<string, string>; nodeArgs: string[]; narrowed: string[]; notes: string[]};

/** Reads the arguments against the test file names and the packs' (packs/, without .json); throws with the way out on a bad argument. */
export const testKitPlan = (args: readonly string[], testFiles: readonly string[], packs: readonly string[]): TestKitPlan => {
  const positional: string[] = [];
  const env: Record<string, string> = {};
  const narrowed: string[] = [];
  let kind: string | undefined;
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]!;
    const value = () => {
      const next = args[++index];
      if (next === undefined || next.startsWith('--')) throw new Error(`${arg} requires a value.`);
      return next;
    };
    if (arg === '--sparse') {
      env.ORNAMENT_HARNESS_DENSE = 'off';
      narrowed.push('sample frames only');
    } else if (arg === '--kind') {
      kind = value();
      if (!(KINDS as readonly string[]).includes(kind)) throw new Error(`--kind takes ${KINDS.join(', ')}, got "${kind}".`);
      narrowed.push(`kind ${kind}`);
    } else if (arg === '--radii' || arg === '--sizes') {
      const list = value();
      if (!LIST.test(list)) throw new Error(`${arg} takes numbers separated by commas, got "${list}".`);
      env[arg === '--radii' ? 'ORNAMENT_HARNESS_RADII' : 'ORNAMENT_HARNESS_SIZES'] = list;
      narrowed.push(`${arg.slice(2)} ${list}`);
    } else if (arg.startsWith('--')) {
      throw new Error(`Unknown option ${arg}.`);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) throw new Error('Name exactly one set or pack.');
  const name = positional[0]!;
  const set = ORNAMENT_SET_IDS.find((id) => id === name) ?? KIT_SETS[name as DressedKit];
  const pack = set === undefined ? name : kitThemeOf(set);
  if (set === undefined && !packs.includes(pack)) {
    throw new Error(`Unknown set "${name}". Sets: ${ORNAMENT_SET_IDS.join(', ')}. Or a pack of packs/: ${packs.filter(isNameChecked).join(', ')}.`);
  }
  if (set === undefined && narrowed.length > 0) {
    throw new Error(`${narrowed.join(', ')}: the options narrow the ornament harness, and ${pack} has no ornament set. Run it without them.`);
  }
  // The set's own files: "cobweb" takes ornaments-harness-cobweb.test.ts and -cobweb-border*.test.ts
  // (no set id is another's followed by "-", so no other set's file matches).
  const files = set === undefined ? [] : testFiles
    .filter((file) => file === `ornaments-harness-${set}.test.ts` || (file.startsWith(`ornaments-harness-${set}-`) && file.endsWith('.test.ts')))
    .sort()
    .map((file) => `tests/${file}`);
  if (set !== undefined && files.length === 0) throw new Error(`No harness file for "${set}": expected tests/ornaments-harness-${set}.test.ts.`);
  const notes: string[] = [];
  if (!packs.includes(pack)) notes.push(`its name is not checked: packs/${pack}.json does not exist yet`);
  else if (!isNameChecked(pack)) notes.push(`its name is not checked: ${pack} was on sale before the rule, or holds backgrounds only`);
  else {
    files.push(NAME_TEST);
    env.PACK_NAME_ONLY = pack;
  }
  if (files.length === 0) throw new Error(`Nothing to run for ${pack}: it has no ornament set, and ${notes.join(', ')}.`);
  const nodeArgs = ['--import', 'tsx', '--test', ...(kind ? [`--test-name-pattern=\\] ${kind}:`] : []), ...files];
  return {files, env, nodeArgs, narrowed, notes};
};
