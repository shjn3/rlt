// Makes designer/: the editor as one HTML file plus a copy of the levels. Needs no game project or server to run.
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { build } from 'vite';

const work = '.package';
const out = 'designer';
const levels = path.join(process.env.ROTATE_RINGS || '../rotate-rings', 'assets/resources/levels');

await build({ logLevel: 'warn', build: { outDir: work, emptyOutDir: true, modulePreload: false, cssCodeSplit: false } });

let html = await readFile(path.join(work, 'index.html'), 'utf8');
const asset = url => readFile(path.join(work, url), 'utf8');
// Browsers do not load module scripts from a file:// page, so everything goes inside the HTML.
const script = /<script type="module" crossorigin src="\/(assets\/[^"]+)"><\/script>/.exec(html);
const style = /<link rel="stylesheet" crossorigin href="\/(assets\/[^"]+)">/.exec(html);
if (!script || !style) throw new Error('The build output changed: script or stylesheet tag not found');
const code = (await asset(script[1])).replace(/<\/script/gi, '<\\/script');
const css = await asset(style[1]);
// An inline module runs after the page is parsed, as the linked one did.
html = html.replace(script[0], () => `<script type="module">${code}</script>`)
    .replace(style[0], () => `<style>${css}</style>`);

await mkdir(path.join(out, 'levels'), { recursive: true });
await writeFile(path.join(out, 'level-editor.html'), html);
for (const name of await readdir(levels)) {
    if (/^level-\d+\.json$/.test(name)) await cp(path.join(levels, name), path.join(out, 'levels', name));
}
await cp('DESIGNER.txt', path.join(out, 'README.txt'));
await rm(work, { recursive: true, force: true });
console.log(`Made ${out}/. Give the whole folder to the designer.`);
