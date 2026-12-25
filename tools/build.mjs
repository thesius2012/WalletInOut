// Copies app/ to dist/ and stamps the offline copy with a version made from the content.  node tools/build.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export function build(out) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(root, 'app'), out, { recursive: true });
  const hash = createHash('sha256');
  for (const f of fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).sort()) hash.update(path.relative(out, f)).update(fs.readFileSync(f));
  const version = hash.digest('hex').slice(0, 10), sw = path.join(out, 'sw.js');
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__VERSION__', version));
  fs.writeFileSync(path.join(out, '.nojekyll'), '');
  return version;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('dist/', build(path.join(root, 'dist')));
