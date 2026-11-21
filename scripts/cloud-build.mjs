// Build the web app for the Cloudflare pilot (safety console, trip links) into dist-cloud/.
import { execSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
execSync('npx vite build --outDir ../dist-cloud --emptyOutDir', { cwd: root, stdio: 'inherit', env: { ...process.env, VITE_LIVE: '1', VITE_API_BASE: '' } });
rmSync(join(root, 'dist-cloud', 'demo.html'), { force: true }); // the 3-phone demo page is for the PC prototype only
console.log('Pilot web app ready in dist-cloud/');
