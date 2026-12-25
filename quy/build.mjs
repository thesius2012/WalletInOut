// Makes quy/dist: the pages, with the look, the money and day rules and the fonts taken from the expense app.  node quy/build.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = import.meta.dirname, main = path.join(here, '..', 'app');
export function build(out = path.join(here, 'dist')) {
  fs.rmSync(out, { recursive: true, force: true });
  fs.cpSync(path.join(here, 'app'), out, { recursive: true });
  fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });
  for (const f of ['400', '500', '600', '700'].flatMap(n => [`bvp-${n}`, `bvp-${n}-vi`]).map(n => n + '.woff2').concat('OFL-BeVietnamPro.txt')) fs.copyFileSync(path.join(main, 'fonts', f), path.join(out, 'fonts', f));
  for (const [from, to = from] of [['core.js'], ['budget.js'], ['update.js'], ['style.css', 'look.css']]) fs.copyFileSync(path.join(main, from), path.join(out, to));
  const hash = createHash('sha256'), sw = path.join(out, 'sw.js');
  for (const f of fs.readdirSync(out, { recursive: true, withFileTypes: true }).filter(e => e.isFile()).map(e => path.join(e.parentPath, e.name)).sort()) hash.update(path.relative(out, f)).update(fs.readFileSync(f));
  const version = hash.digest('hex').slice(0, 10);
  fs.writeFileSync(sw, fs.readFileSync(sw, 'utf8').replace('__VERSION__', version));
  return version;
}
if (process.argv[1] === fileURLToPath(import.meta.url)) console.log('quy/dist/', build());
