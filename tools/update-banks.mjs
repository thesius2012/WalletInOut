// Refreshes app/banks.js from the public lists of vietqr.io.  node tools/update-banks.mjs
import fs from 'node:fs';
import path from 'node:path';

const get = async name => (await fetch('https://api.vietqr.io/v2/' + name)).json();
const [banks, ios, android] = await Promise.all(['banks', 'ios-app-deeplinks', 'android-app-deeplinks'].map(get));
const apps = new Map();
for (const [i, list] of [ios.apps, android.apps].entries())
  for (const a of list) {
    const row = apps.get(a.appId) ?? [a.appId, a.appName.replace(/[\u200b-\u206f]/g, '').trim(), 0, 0];
    row[2 + i] = a.autofill ? 1 : 0; apps.set(a.appId, row);
  }
const lines = rows => rows.map(r => '  ' + JSON.stringify(r)).join(',\n');
fs.writeFileSync(path.join(import.meta.dirname, '..', 'app', 'banks.js'), `// Made by tools/update-banks.mjs from the public lists of vietqr.io. Do not edit by hand.
// [number in the QR code, code, name]
export const BANKS = [\n${lines(banks.data.map(b => [b.bin, b.code.toLowerCase(), b.shortName]))},\n];
// [app, name, fills in the details on iPhone, on Android]
export const PAY_APPS = [\n${lines([...apps.values()])},\n];\n`);
console.log(banks.data.length, 'banks,', apps.size, 'apps');
