import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const project = resolve(fileURLToPath(new URL('..', import.meta.url)));
const output = resolve(project, process.env.SHOWCASE_OUTPUT ?? 'dist/showcase');
if (!output.startsWith(`${project}/dist/`)) throw new Error('Showcase output must be inside the project dist directory.');
// The public demo must not contain private LAN URLs or send visitor lyrics to
// an unverified service. Bundled and visitor-supplied translations remain usable.
const result = spawnSync('npm', ['run', 'build:preview'], { cwd: project, stdio: 'inherit', env: { ...process.env, VITE_TRANSLATION_API_URL: '' } });
if (result.status !== 0) process.exit(result.status ?? 1);
await rm(output, { recursive: true, force: true });
await mkdir(resolve(output, 'demo'), { recursive: true });
for (const name of ['style.css', 'site.js', 'favicon.svg', 'social.svg', 'social.png']) await cp(resolve(project, 'showcase', name), resolve(output, name));
const siteUrl = (process.env.PUBLIC_SITE_URL ?? 'https://abhimanyucheekoti.github.io/Verse').replace(/\/$/, '');
const url = new URL(siteUrl);
if (url.protocol !== 'https:' || /[<>"']/.test(siteUrl)) throw new Error('PUBLIC_SITE_URL must be an HTTPS site URL.');
const template = await readFile(resolve(project, 'showcase/index.html'), 'utf8');
await writeFile(resolve(output, 'index.html'), template.replaceAll('{{SITE_URL}}', siteUrl));
await cp(resolve(project, 'dist/Verse-preview.html'), resolve(output, 'demo/index.html'));
await writeFile(resolve(output, '.nojekyll'), '');
console.log(`Showcase built: ${output}`);
