import { cp, mkdir, rm, stat, readFile, writeFile, readdir } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
// Only this script's generated output is replaced; source artwork is preserved.
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const path of ['index.html', 'style.css', '.nojekyll', 'src', 'assets']) {
  await cp(new URL(path, root), new URL(path, dist), { recursive: true });
}
// Version every module edge, not only the entry point: a phone must not mix a
// fresh app.js with a cached rendering engine after a GitHub Pages update.
const { version } = JSON.parse(await readFile(new URL('package.json', root), 'utf8'));
for (const file of await readdir(new URL('src/', dist))) {
  if (!file.endsWith('.js')) continue;
  const target = new URL(`src/${file}`, dist);
  const code = await readFile(target, 'utf8');
  await writeFile(target, code.replace(/(from\s+['"])(\.\/[^'"]+\.js)(['"])/g, `$1$2?v=${version}$3`));
}
const entry = new URL('index.html', dist);
const html = await readFile(entry, 'utf8');
await writeFile(entry, html.replace('./src/app.js"', `./src/app.js?v=${version}"`).replace('./style.css"', `./style.css?v=${version}"`));
await stat(entry);
console.log('Built dist/ — self-contained static files, ready for GitHub Pages.');
