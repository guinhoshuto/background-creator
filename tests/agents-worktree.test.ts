import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';

// AGENTS.md and the vault's worktree hook must give an agent one order: the raw `git worktree add` that AGENTS.md
// prescribed is what the hook advises against, and its base was easy to drop, so a task branch started from
// whatever the main checkout held (BGC-32: the floral branch carried a Y2K commit). Same guard as the se-dev-kit's.
const agents = readFileSync(new URL('../AGENTS.md', import.meta.url), 'utf8');

test('AGENTS.md creates the task worktree through novo_worktree.py from origin/main, never a raw git worktree add', () => {
  assert.doesNotMatch(agents, /worktree\s+add\b/);
  assert.ok(
    agents.includes('`python3 ~/obsidian/AI/scripts/novo_worktree.py ~/dev/firulas/background-creator <topic> --base origin/main`'),
    'AGENTS.md does not name the novo_worktree.py command with --base origin/main',
  );
});

test('AGENTS.md never tells an agent to remove a worktree by hand', () => {
  assert.doesNotMatch(agents, /worktree\s+(?:remove|rm)\b/);
});
