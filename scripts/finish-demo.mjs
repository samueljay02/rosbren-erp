// Embeds the Postgres (PGlite) engine, gzip+base64, so the single HTML file runs with no downloads.
import fs from 'node:fs';
import zlib from 'node:zlib';
const dir = 'node_modules/@electric-sql/pglite/dist/';
const pack = (f) => zlib.gzipSync(fs.readFileSync(dir + f), { level: 9 }).toString('base64');
const f = 'dist-demo/index.html';
let html = fs.readFileSync(f, 'utf8');
const favicon = 'data:image/svg+xml;base64,' + fs.readFileSync('public/favicon.svg').toString('base64');
html = html.replace(/<link rel="icon"[^>]*>/, `<link rel="icon" type="image/svg+xml" href="${favicon}" />`);
const assets = `<script>window.__PGLITE__={wasm:"${pack('pglite.wasm')}",initdb:"${pack('initdb.wasm')}",data:"${pack('pglite.data')}"};</script>`;
html = html.replace('<head>', '<head>\n    <!-- Rosbren ERP — self-contained demo build (database runs inside the browser) -->\n    ' + assets);
fs.writeFileSync(f, html);
for (const x of fs.readdirSync('dist-demo')) if (x !== 'index.html') fs.rmSync('dist-demo/' + x, { recursive: true });
console.log('dist-demo/index.html', (html.length / 1048576).toFixed(1) + ' MB');
