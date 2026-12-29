import { build } from 'esbuild';
import { cp, mkdir, rm, readFile, writeFile } from 'node:fs/promises';

const publicDir = new URL('../public/', import.meta.url);
const output = new URL('../dist/', import.meta.url);
await mkdir(output, { recursive: true });
// Only publish assets used by the current UI, manifest and social previews.
const assets = [
  'index.html',
  '404.html',
  'brand/icon.svg',
  'brand/icon-180.png',
  'brand/icon-192.png',
  'brand/icon-512.png',
  'brand/share.png',
  'brand/site.webmanifest',
  'brand/skyline.svg',
  'brand/part2.css',
  'brand/upgrade.css',
  'brand/workspace.css',
];
await mkdir(new URL('brand/', output), { recursive: true });
for (const stale of ['style.css', 'brand/site.css']) {
  await rm(new URL(stale, output), { force: true });
}
await Promise.all(assets.map((name) => cp(new URL(name, publicDir), new URL(name, output))));
await build({
  entryPoints: ['public/app.js'],
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  outfile: 'dist/app.js',
  treeShaking: true,
  charset: 'utf8',
});
const index = new URL('index.html', output);

// The checked-in HTML uses relative URLs for local development. Build-time social metadata
// uses the deployed host so crawlers can resolve the image without running JavaScript.
if (process.env.VERCEL === '1') {
  const host =
    process.env.VERCEL_ENV === 'production'
      ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
      : process.env.VERCEL_URL;
  if (host) {
    if (!/^(?:[a-z0-9-]+\.)+[a-z0-9-]+$/i.test(host)) throw new Error('Invalid Vercel deployment host');
    const html = await readFile(index, 'utf8');
    await writeFile(
      index,
      html.replace(
        /(<meta (?:property="og:image"|name="twitter:image") content=")[^"]+("\s*\/>)/g,
        `$1https://${host}/brand/share.png$2`,
      ),
    );
  }
}

console.log('XXAPICK static site is ready.');
