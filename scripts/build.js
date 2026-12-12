/**
 * Builds the site into `dist/`: the landing page as it is, and under `demo/` Cockpit's own page
 * at the pinned commit (its code, its styles and the packages it loads), with the demo's
 * stand-in daemon loaded ahead of it and the recording it plays. `--serve` then serves `dist/`
 * as GitHub Pages will, under the site's path.
 *
 *   bun scripts/build.js [--serve] [--port 4780]
 */
import { cp, rm } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { cockpit, cockpitRef, ROOT } from './cockpit.js';

const DIST = join(ROOT, 'dist');
const DEMO = join(DIST, 'demo');
/** The path GitHub Pages serves the site under: the repository's name. */
const BASE = '/cockpit-www/';

/**
 * `text` with `found` replaced; a build that cannot find it stops, as Cockpit's page has changed
 * under this script.
 * @param {string} text @param {string | RegExp} found @param {string} replacement
 */
function swap(text, found, replacement) {
  const swapped = text.replace(found, replacement);
  if (swapped === text) throw new Error(`Cockpit's index.html no longer has ${found}: see what became of it, and update scripts/build.js`);
  return swapped;
}

await rm(DIST, { recursive: true, force: true });
for (const part of ['index.html', 'styles', 'src', 'assets']) await cp(join(ROOT, part), join(DIST, part), { recursive: true });

const checkout = await cockpit();
// What Cockpit's daemon serves its page: its own folders, and the packages the page loads, each
// at the path it is served at.
const { STATIC_DIRS, VENDOR_FILES } = await import(join(checkout, 'daemon', 'ui-files.js'));
for (const dir of STATIC_DIRS) await cp(join(checkout, dir), join(DEMO, dir), { recursive: true });
for (const [served, file] of Object.entries(VENDOR_FILES)) await cp(join(checkout, file), join(DEMO, served));

// Cockpit's daemon serves from the root of its own address; the site is under a path of
// GitHub's, so what the page names from the root is named from the page instead.
const FROM_ROOT = new RegExp(`(["'\`])/(?=(?:${[...STATIC_DIRS, 'vendor'].join('|')})/)`, 'g');
let index = (await Bun.file(join(checkout, 'index.html')).text()).replace(FROM_ROOT, '$1./');
for await (const path of new Bun.Glob(`{${STATIC_DIRS.join(',')}}/**/*.{js,css}`).scan({ cwd: DEMO })) {
  const file = Bun.file(join(DEMO, path));
  const text = await file.text();
  const local = text.replace(FROM_ROOT, '$1./');
  if (local !== text) await Bun.write(file, local);
}

// The site's own copies of Cockpit's fonts, so the demo asks no third party for anything.
index = swap(index, /\s*<link\b[^>]*fonts\.googleapis\.com\/css2[^>]*>/, '\n    <link rel="stylesheet" href="../styles/fonts.css" />');
index = index.replace(/\s*<link\b[^>]*rel="preconnect"[^>]*>/g, '');
// The stand-in takes the daemon's place before Cockpit's own code runs.
index = swap(index, '<script type="module" src="src/main.js"></script>', '<script type="module" src="daemon.js"></script>\n    <script type="module" src="src/main.js"></script>');
index = swap(index, '<title>Cockpit</title>', '<title>Cockpit: live demo</title>');
if (/https?:\/\//.test(index.replace(/xmlns='http:[^']*'/g, ''))) throw new Error("Cockpit's index.html loads something from another site: serve it from here instead (scripts/build.js)");
await Bun.write(join(DEMO, 'index.html'), index);

for (const file of ['daemon.js', 'replay.js', 'recording.json']) await cp(join(ROOT, 'demo', file), join(DEMO, file));
const { cockpit: recordedFrom } = await Bun.file(join(DEMO, 'recording.json')).json();
if (recordedFrom !== (await cockpitRef())) {
  throw new Error(`demo/recording.json was recorded from Cockpit ${recordedFrom}, and cockpit.ref now names another commit: record it again (README: Recording the demo)`);
}
console.log(`Built ${DIST}`);

const { values } = parseArgs({ options: { serve: { type: 'boolean' }, port: { type: 'string', default: '4780' } } });
if (values.serve) {
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: Number(values.port),
    async fetch(req) {
      const { pathname } = new URL(req.url);
      if (!pathname.startsWith(BASE)) return pathname === '/' ? Response.redirect(BASE) : new Response('Not found', { status: 404 });
      const path = join(DIST, decodeURIComponent(pathname.slice(BASE.length)));
      if (!path.startsWith(DIST)) return new Response('Not found', { status: 404 });
      // A folder is its index page, at its address with the slash, as on GitHub Pages.
      if (!pathname.endsWith('/') && !extname(path)) return Response.redirect(`${pathname}/`);
      const file = Bun.file(pathname.endsWith('/') ? join(path, 'index.html') : path);
      return (await file.exists()) ? new Response(file) : new Response('Not found', { status: 404 });
    },
  });
  console.log(`Serving it at http://localhost:${server.port}${BASE}`);
}
