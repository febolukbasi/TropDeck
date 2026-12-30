// Compiles the modules under test into one ESM bundle the Node test runner can import.
import { build } from 'esbuild';
import { resolve } from 'node:path';

await build({
  entryPoints: ['tests/entry.ts'],
  outfile: 'tests/.build/bundle.mjs',
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'esm',
  logLevel: 'warning',
  alias: { '@shared': resolve('src/shared') }
});

console.log('test bundle ready -> tests/.build/bundle.mjs');
