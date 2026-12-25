import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { INBOX } from '../app/inbox.js';
import { FUND } from '../app/fund-link.js';
import { refusal } from '../inbox/src/receipt.js';
import { build } from '../tools/build.mjs';

const app = path.join(import.meta.dirname, '..', 'app');
const list = (dir, base = '') => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? list(path.join(dir, e.name), base + e.name + '/') : [base + e.name]);
const shell = text => JSON.parse(text.match(/const FILES = (\[[^\]]*\])/)[1].replace(/'/g, '"').replace(/,\s*\]/, ']'));

test('the offline copy holds every file the app needs, and no missing one', () => {
  const need = list(app).filter(f => f !== 'sw.js' && !f.endsWith('.txt')).sort();
  assert.deepEqual(shell(fs.readFileSync(path.join(app, 'sw.js'), 'utf8')).filter(f => f !== './').sort(), need);
});
test('a build stamps a version that changes only with the content', () => {
  const out = fs.mkdtempSync(path.join(import.meta.dirname, '..', 'dist-test-'));
  try {
    const one = build(out), two = build(out);
    assert.equal(one, two);
    const sw = fs.readFileSync(path.join(out, 'sw.js'), 'utf8');
    assert.ok(sw.includes(one) && !sw.includes('__VERSION__'));
    assert.ok(fs.existsSync(path.join(out, '.nojekyll')));
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
test('nothing points to another site, except the bank app link, the inbox and the shared fund', () => {
  for (const f of list(app).filter(f => f !== 'jsqr.js' && /\.(html|css|js|webmanifest)$/.test(f)))
    assert.doesNotMatch(fs.readFileSync(path.join(app, f), 'utf8').replaceAll('http://www.w3.org/2000/svg', '').replace('https://dl.vietqr.io/pay?', '').replace(`INBOX = '${INBOX}'`, '').replace(`FUND = '${FUND}'`, '').replace(`connect-src 'self' ${INBOX};`, ''), /https?:\/\//, f);
});
test('the guide explains every message the phone can show', () => {
  const guide = fs.readFileSync(path.join(app, 'huong-dan.html'), 'utf8'), worker = fs.readFileSync(path.join(app, '..', 'inbox', 'src', 'worker.js'), 'utf8');
  for (const text of ['', 'x', 'thành công', 'nhận tiền thành công']) assert.ok(guide.includes(refusal(text).split(/\.| trên màn hình/)[0]), refusal(text));
  assert.ok(worker.includes('Hộp thư này không còn') && guide.includes('Hộp thư này không còn'));
});
test('every page has a content security policy, and only the app may reach the inbox', () => {
  for (const f of list(app).filter(f => f.endsWith('.html'))) {
    const policy = fs.readFileSync(path.join(app, f), 'utf8').match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
    assert.match(policy, /^default-src 'none';/, f); assert.doesNotMatch(policy, /script-src[^;]*(unsafe|\*|http)/, f);
    assert.equal(policy.includes(INBOX), f === 'index.html', f);
  }
});
test('any change to a file gives both apps a new version, or phones would keep the old one', async () => {
  const root = path.join(import.meta.dirname, '..'), copy = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-tieu-test-')), out = path.join(copy, 'out');
  try {
    for (const p of ['app', 'quy/app', 'quy/build.mjs', 'tools/build.mjs', 'package.json']) fs.cpSync(path.join(root, p), path.join(copy, p), { recursive: true });
    for (const [builder, name] of [['tools/build.mjs', 'app/budget.js'], ['quy/build.mjs', 'app/budget.js'], ['quy/build.mjs', 'quy/app/fund.js']]) {
      const { build } = await import(pathToFileURL(path.join(copy, builder)).href), file = path.join(copy, name), text = fs.readFileSync(file), before = build(out);
      fs.appendFileSync(file, '\n// later'); assert.notEqual(build(out), before, builder + ' ' + name); fs.writeFileSync(file, text); assert.equal(build(out), before);
      fs.writeFileSync(path.join(out, 'left-over.js'), ''); assert.equal(build(out), before); assert.ok(!fs.existsSync(path.join(out, 'left-over.js')));
    }
  } finally { fs.rmSync(copy, { recursive: true, force: true }); }
});
