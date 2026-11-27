import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  plugins: [{
    name: 'installable-app',
    apply: 'build',
    generateBundle(_options, bundle) {
      const icon = readFileSync(new URL('./icon.png', import.meta.url));
      const version = createHash('sha256');
      for (const asset of Object.values(bundle)) version.update(asset.type === 'chunk' ? asset.code : asset.source);
      version.update(icon).update(readFileSync(new URL('./app.webmanifest', import.meta.url)));
      const prefix = 'figurinha-facil-';
      const cache = prefix + version.digest('hex').slice(0, 16);
      const shell = ['./', './app.webmanifest', './icon.png', ...Object.keys(bundle)
        .filter(name => /\.(js|css)$/.test(name) && !/ffmpeg-core/.test(name))
        .map(name => './' + name)];
      this.emitFile({ type: 'asset', fileName: 'icon.png', source: icon });
      this.emitFile({ type: 'asset', fileName: 'app.webmanifest',
        source: readFileSync(new URL('./app.webmanifest', import.meta.url)) });
      this.emitFile({ type: 'asset', fileName: 'sw.js', source: `
        const name = ${JSON.stringify(cache)};
        self.addEventListener('install', event => event.waitUntil(
          caches.open(name).then(cache => cache.addAll(${JSON.stringify(shell)}))
        ));
        self.addEventListener('activate', event => event.waitUntil(
          caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith(${JSON.stringify(prefix)}) && key !== name)
            .map(key => caches.delete(key)))).then(() => self.clients.claim())
        ));
        self.addEventListener('fetch', event => {
          const url = new URL(event.request.url);
          if (event.request.method !== 'GET' || event.request.headers.has('range') ||
              url.protocol !== 'https:' && url.protocol !== 'http:' ||
              !url.href.startsWith(self.registration.scope)) return;
          if (event.request.mode === 'navigate') {
            event.respondWith(fetch(event.request).catch(() => caches.open(name).then(cache => cache.match('./'))));
          } else {
            event.respondWith(caches.open(name).then(cache => cache.match(event.request)).then(found => found || fetch(event.request)));
          }
        });
      ` });
    },
  }],
});
