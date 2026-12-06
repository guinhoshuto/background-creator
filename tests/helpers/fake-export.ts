// Loaded with --import before scripts/pack.ts by tests/pack-give-way.test.ts: the real script without a renderer.
// Every import of scripts/export.ts resolves to tests/helpers/fake-export-module.ts, which re-exports the real module
// and replaces createBundle and exportAsset; its own import of the real module is left alone.
import {registerHooks} from 'node:module';

const fake = new URL('./fake-export-module.ts', import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    const resolved = nextResolve(specifier, context);
    if (resolved.url.endsWith('/scripts/export.ts') && context.parentURL !== fake) return {...resolved, url: fake};
    return resolved;
  },
});
