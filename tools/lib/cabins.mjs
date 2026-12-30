// The insides of the cars (game/assets/cars/inside), read from disk for tests without a browser: importing this is enough.
import fs from 'node:fs';
import { installInside } from '../../game/src/models/carinside.js';
const at = new URL('../../game/assets/cars/inside/', import.meta.url);
for (const f of fs.readdirSync(at)) if (f.endsWith('.bin')) { const b = fs.readFileSync(new URL(f, at)); await installInside(f.slice(0, -4), b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }
