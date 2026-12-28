// Loaded with --import before scripts/stills.ts, scripts/qa-kit.ts and scripts/validate-exports.ts by
// tests/render-exit.test.ts and tests/validate-alpha.test.ts: the real script without a bundler or a renderer
// (tests/helpers/fake-remotion-module.ts).
import {registerHooks} from 'node:module';

const fake = new URL('./fake-remotion-module.ts', import.meta.url).href;
const REPLACED = new Set(['@remotion/bundler', '@remotion/renderer']);

registerHooks({
  resolve: (specifier, context, nextResolve) => (REPLACED.has(specifier)
    ? {...nextResolve(fake, context), url: fake}
    : nextResolve(specifier, context)),
});
