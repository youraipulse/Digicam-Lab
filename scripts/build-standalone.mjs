// Builds one self-contained HTML file (CSS, JS and fonts inlined) that opens by
// double-click, with no server and no internet:  dist-standalone/index.html
import { build } from 'vite';
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const tmp = join(root, 'dist-standalone', '.build');
const outDir = join(root, 'dist-standalone');

await build({
  root,
  base: './',
  logLevel: 'warn',
  build: { outDir: tmp, emptyOutDir: true, assetsInlineLimit: 10_000_000, modulePreload: { polyfill: false } },
});

const assetsDir = join(tmp, 'assets');
const files = readdirSync(assetsDir);
const leftovers = files.filter((f) => !/\.(js|css)$/.test(f));
if (leftovers.length) throw new Error(`Assets were not inlined: ${leftovers.join(', ')}`);
const js = files.filter((f) => f.endsWith('.js')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');
const css = files.filter((f) => f.endsWith('.css')).map((f) => readFileSync(join(assetsDir, f), 'utf8')).join('\n');
const favicon = `data:image/svg+xml;base64,${readFileSync(join(root, 'public', 'favicon.svg')).toString('base64')}`;

const html = readFileSync(join(tmp, 'index.html'), 'utf8')
  .replace(/<script type="module"[^>]*src="[^"]+"[^>]*><\/script>\s*/g, '')
  .replace(/<link rel="stylesheet"[^>]*href="\.\/assets\/[^"]+"[^>]*>\s*/g, '')
  .replace(/href="\.\/favicon\.svg"/, () => `href="${favicon}"`);

const style = `<style>\n${css}\n</style>`;
const script = `<script type="module">\n${js.replace(/<\/script/gi, '<\\/script')}\n</script>`;
// function replacers: the bundle may contain "$&"-like sequences
const out = html.replace('</head>', () => `${style}\n</head>`).replace('</body>', () => `${script}\n</body>`);

rmSync(tmp, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });
const path = join(outDir, 'index.html');
writeFileSync(path, out);
console.log(`dist-standalone/index.html  ${(statSync(path).size / 1e3).toFixed(0)} KB`);
