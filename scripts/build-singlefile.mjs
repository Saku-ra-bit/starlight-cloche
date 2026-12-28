import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import { viteSingleFile } from 'vite-plugin-singlefile';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const OUT_DIR = path.join(ROOT, 'dist-single');
const FINAL_HTML = path.join(OUT_DIR, 'eternal-rose-confession.html');

function convertModuleToClassicScript(html) {
  // Move Vite's inlined ES module script out of <head> to before </body> as a plain classic <script>
  // so Android content://, WeChat handoffs, and strict file:// viewers never block execution.
  const re = /<script\s+type="module"(?:\s+crossorigin)?\s*>([\s\S]*?)<\/script>/i;
  const match = html.match(re);
  if (!match) {
    throw new Error('Could not locate inlined <script type="module"> block to convert to classic script.');
  }
  const code = match[1];
  let out = html.replace(re, '');
  out = out.replace(/<(script|link)([^>]*?)\s+crossorigin(?:="[^"]*")?([^>]*)>/gi, '<$1$2$3>');
  out = out.replace('</body>', () => `<script>${code}</script>\n</body>`);
  return out;
}

console.log('[build:single] Building offline single-file IIFE bundle...');

await build({
  root: ROOT,
  base: './',
  plugins: [viteSingleFile()],
  assetsInclude: ['**/*.glb', '**/*.hdr'],
  build: {
    outDir: OUT_DIR,
    emptyOutDir: true,
    assetsInlineLimit: 20971520,
    sourcemap: false,
    rollupOptions: {
      input: path.resolve(ROOT, 'index.html'),
      output: {
        format: 'iife',
        inlineDynamicImports: true,
      },
    },
  },
});

const builtIndex = path.join(OUT_DIR, 'index.html');
if (!fs.existsSync(builtIndex)) {
  throw new Error(`Expected built HTML at ${builtIndex}`);
}

let html = fs.readFileSync(builtIndex, 'utf8');
html = convertModuleToClassicScript(html);

// Static safety assertions
if (/<script[^>]+type\s*=\s*["']module["']/i.test(html)) {
  throw new Error('Static audit failed: found remaining <script type="module"> in single-file HTML.');
}
if (/<(?:script|link)\b[^>]*\bcrossorigin\b/i.test(html)) {
  throw new Error('Static audit failed: found remaining crossorigin attribute on HTML <script>/<link> tag.');
}
if (/<(?:script|link)\b[^>]*(?:src|href)\s*=\s*["']https?:\/\//i.test(html)) {
  throw new Error('Static audit failed: found external HTTP(S) <script> or <link> dependency.');
}

fs.writeFileSync(FINAL_HTML, html, 'utf8');
fs.unlinkSync(builtIndex);

const sizeKb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log(`[build:single] OK -> ${FINAL_HTML} (${sizeKb} KB, classic IIFE, zero external dependencies)`);
