import { cp, mkdir, rm, stat } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const dist = new URL('dist/', root);
// Only this script's generated output is replaced; source artwork is preserved.
await rm(dist, { recursive: true, force: true });
await mkdir(dist, { recursive: true });
for (const path of ['index.html', 'style.css', '.nojekyll', 'src', 'assets']) {
  await cp(new URL(path, root), new URL(path, dist), { recursive: true });
}
await stat(new URL('index.html', dist));
console.log('Built dist/ — self-contained static files, ready for GitHub Pages.');
