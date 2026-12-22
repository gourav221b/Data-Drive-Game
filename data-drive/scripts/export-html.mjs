// Copies the single-file build somewhere it can be opened by double-clicking.
import { copyFileSync, statSync } from 'node:fs';

const out = new URL('../../DATA-DRIVE.html', import.meta.url);
copyFileSync(new URL('../dist/index.html', import.meta.url), out);
console.log(`Wrote ${out.pathname} (${(statSync(out).size / 1e6).toFixed(1)} MB)`);
