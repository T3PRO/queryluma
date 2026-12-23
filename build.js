const fs = require('fs');
const path = require('path');
const esbuild = require('esbuild');

const out = path.join(__dirname, 'bundle');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const shared = { bundle: true, platform: 'browser', target: 'chrome130', loader: { '.woff2': 'file', '.woff': 'file' }, assetNames: 'fonts/[name]-[hash]', logLevel: 'warning', legalComments: 'eof' };

Promise.all([
  esbuild.build({ ...shared, format: 'esm', entryPoints: ['src/renderer/main.js'], outfile: 'bundle/app.js' }),
  esbuild.build({ ...shared, format: 'iife', entryPoints: ['src/renderer/worker.js'], outfile: 'bundle/worker.js' }),
  esbuild.build({ bundle: true, platform: 'node', format: 'cjs', target: 'node20', entryPoints: ['src/shared/sqltext.js'], outfile: 'bundle/sqltext.cjs', logLevel: 'warning' }),
]).then(() => {
  fs.copyFileSync('src/renderer/index.html', path.join(out, 'index.html'));
  fs.copyFileSync(require.resolve('sql.js/dist/sql-wasm-browser.wasm'), path.join(out, 'sql-wasm-browser.wasm'));
  fs.cpSync('src/renderer/brand', path.join(out, 'brand'), { recursive: true });
  for (const name of ['@fontsource-variable/jetbrains-mono', '@fontsource-variable/orbitron', '@fontsource/rajdhani', 'sql.js']) {
    const dependency = path.join('node_modules', name);
    const notices = path.join(out, 'third-party-notices', name);
    fs.mkdirSync(notices, { recursive: true });
    fs.copyFileSync(path.join(dependency, 'LICENSE'), path.join(notices, 'LICENSE'));
  }
}).catch(e => { console.error(e.message); process.exit(1); });
