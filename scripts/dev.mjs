// Runs the Vite dev server and Electron together with hot reload for the UI.
import { createServer } from 'vite';
import { spawn } from 'node:child_process';
import electronPath from 'electron';

const server = await createServer({ configFile: 'vite.config.ts' });
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? `http://localhost:${server.config.server.port}`;
server.printUrls();

const { execSync } = await import('node:child_process');
execSync('node scripts/build-main.mjs', { stdio: 'inherit' });

const child = spawn(electronPath, ['.'], {
  stdio: 'inherit',
  env: { ...process.env, VITE_DEV_SERVER_URL: url, NODE_ENV: 'development' }
});

child.on('close', async () => {
  await server.close();
  process.exit(0);
});
