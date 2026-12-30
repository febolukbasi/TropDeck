// Bundles the Electron main process and preload script with esbuild.
import { build } from 'esbuild';
import { copyFileSync, mkdirSync, existsSync } from 'node:fs';

const shared = {
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  sourcemap: false,
  minify: false,
  logLevel: 'info',
  // Electron is provided by the runtime. The two ws add-ons are optional and
  // guarded by try/catch inside ws itself.
  external: ['electron', 'bufferutil', 'utf-8-validate']
};

mkdirSync('dist/main', { recursive: true });

await build({ ...shared, entryPoints: ['src/main/main.ts'], outfile: 'dist/main/main.cjs' });
await build({ ...shared, entryPoints: ['src/main/preload.ts'], outfile: 'dist/main/preload.cjs' });

if (existsSync('build/icon.png')) copyFileSync('build/icon.png', 'dist/icon.png');

console.log('main process bundled -> dist/main');
