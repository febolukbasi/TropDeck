// Prints one of the PowerShell scripts from src/main/system.ts so the Windows build machine
// can parse and run it: node scripts/extract-ps.mjs FRONT_SCRIPT | BROWSERS_SCRIPT
import { readFileSync } from 'node:fs';
const name = process.argv[2] || 'FRONT_SCRIPT';
const src = readFileSync('src/main/system.ts', 'utf8');
const marker = `const ${name} = String.raw\``;
const start = src.indexOf(marker);
if (start < 0) throw new Error(`${name} not found`);
process.stdout.write(src.slice(start + marker.length, src.indexOf('`;', start)));
