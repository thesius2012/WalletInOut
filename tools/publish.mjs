// Builds the app and puts it on the gh-pages branch of its own repo.  node tools/publish.mjs <repo url>
// Never point it at the emde repo: that branch belongs to the speaking trainer.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { build } from './build.mjs';

const repo = process.argv[2];
if (!repo || /\/emde(\.git)?\/?$/.test(repo)) { console.error('Usage: node tools/publish.mjs <url of the app\'s own repo>'); process.exit(1); }
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'chi-tieu-')), site = path.join(temp, 'site');
const email = execFileSync('git', ['config', 'user.email'], { cwd: import.meta.dirname, encoding: 'utf8' }).trim();      // the private address set for this branch
const git = (...args) => execFileSync('git', ['-c', `user.email=${email}`, '-c', 'core.safecrlf=false', '-c', 'core.autocrlf=false', ...args], { cwd: site, encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }).trim();
try {
  fs.mkdirSync(site); git('init', '-q', '-b', 'gh-pages'); git('remote', 'add', 'origin', repo);
  if (git('ls-remote', '--heads', 'origin', 'gh-pages')) { git('fetch', '-q', 'origin', 'gh-pages'); git('reset', '-q', '--soft', 'FETCH_HEAD'); }
  const copy = path.join(temp, 'build'), version = build(copy);
  fs.cpSync(copy, site, { recursive: true });
  for (const name of fs.readdirSync(site)) if (name !== '.git' && !fs.existsSync(path.join(copy, name))) fs.rmSync(path.join(site, name), { recursive: true });
  git('add', '-A');
  if (!git('status', '--porcelain')) console.log('Nothing new to publish.');
  else { git('commit', '-q', '-m', `Publish version ${version}`); git('push', '-q', 'origin', 'gh-pages'); console.log('Published version', version); }
} finally { fs.rmSync(temp, { recursive: true, force: true }); }
