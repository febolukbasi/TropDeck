// Prints the bring-to-front PowerShell script from src/main/system.ts (checked on the Windows build machine).
import { readFileSync } from 'node:fs';
const src = readFileSync('src/main/system.ts', 'utf8');
const start = src.indexOf('const FRONT_SCRIPT = String.raw`');
if (start < 0) throw new Error('FRONT_SCRIPT not found');
const body = src.slice(start + 'const FRONT_SCRIPT = String.raw`'.length, src.indexOf('`;', start));
process.stdout.write(body);
