// A self-contained, offline preview can open without a development server.
import { readFile, readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = new URL('../dist/preview/', import.meta.url);
const assets = await readdir(new URL('assets/', root));
const jsName = assets.find(name => name.endsWith('.js'));
const cssName = assets.find(name => name.endsWith('.css'));
const audioName = assets.find(name => name.endsWith('.wav'));
if (!jsName || !cssName || !audioName) throw new Error('Build the preview before exporting.');
const audio = await readFile(new URL(`assets/${audioName}`, root));
const css = await readFile(new URL(`assets/${cssName}`, root), 'utf8');
let js = await readFile(new URL(`assets/${jsName}`, root), 'utf8');
js = js.replace(`/assets/${audioName}`, `data:audio/wav;base64,${audio.toString('base64')}`);
let html = await readFile(new URL('index.html', root), 'utf8');
html = html.replace(/<script[^>]*src="[^"]+"[^>]*><\/script>/, () => `<script type="module">${js.replaceAll('</script', '<\\/script')}</script>`);
html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`);
const output = new URL('../Verse-preview.html', root);
await writeFile(output, html);
console.log(`Offline preview: ${fileURLToPath(output)}`);
