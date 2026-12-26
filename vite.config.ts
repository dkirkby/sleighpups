import { createHash } from 'node:crypto';
import { defineConfig, type Plugin } from 'vite';

/** What public/ holds, which Vite copies without telling plugins. */
const COPIED = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/apple-touch-icon.png'];

/**
 * Writes sw.js, which keeps a copy of the whole game so that it opens without a connection. Everything in assets/ is named
 * after its contents, so a copy never goes stale; the page itself is fetched fresh whenever there is a connection.
 */
function offline(): Plugin {
  return {
    name: 'offline', apply: 'build',
    generateBundle(_, bundle) {
      const files = [...COPIED, ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map')).map((f) => `./${f}`)].sort();
      const page = bundle['index.html'], version = createHash('sha256').update(files.join()).update(page && 'source' in page ? page.source : '').digest('hex').slice(0, 10);
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `const CACHE = 'sleigh-pups-${version}', FILES = ${JSON.stringify(files)};
self.addEventListener('install', (e) => e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES.map((f) => new Request(f, { cache: 'reload' }))))));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys().then((all) => Promise.all(all.filter((k) => k.startsWith('sleigh-pups-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', (e) => {
  const { request } = e;
  if (request.method !== 'GET' || new URL(request.url).origin !== location.origin) return;
  if (request.mode === 'navigate') {
    const kept = () => caches.match('./', { cacheName: CACHE });
    const slow = new Promise((ok) => setTimeout(ok, 4000)).then(kept);
    e.respondWith(Promise.race([fetch(request).catch(kept), slow.then((r) => r || new Promise(() => {}))]).then((r) => r || Response.error()));
  } else e.respondWith(caches.match(request, { cacheName: CACHE }).then((r) => r || fetch(request)));
});
` });
    },
  };
}

// Relative base so dist/ works from any folder or static host.
export default defineConfig({
  base: './',
  build: { chunkSizeWarningLimit: 1100 },
  plugins: [offline()],
});
