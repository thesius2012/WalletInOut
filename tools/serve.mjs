// Serves a folder on this computer only.  node tools/serve.mjs [folder] [port]
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const serve = (folder, port) => new Promise(done => {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(folder, name.endsWith('/') ? name + 'index.html' : name);
    if (!file.startsWith(folder) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' }).end(fs.readFileSync(file));
  }).listen(port, '127.0.0.1', () => done(server));
});
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [folder = 'app', port = '5180'] = process.argv.slice(2);
  await serve(path.resolve(root, folder), Number(port));
  console.log(`http://localhost:${port}/`);
}
