// Service worker: permite abrir o site sem internet
const VERSAO = 'radar-v22';
const ARQUIVOS = [
  './',
  'index.html',
  'css/style.css',
  'js/app.js',
  'js/charts.js',
  'js/chart.umd.js',
  'data/estados.json',
  'data/estados/RO.json',
  'data/orientacoes.json',
  'icons/icon.svg',
  'img/gabi.png',
  'manifest.json',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSAO).then((c) => Promise.allSettled(ARQUIVOS.map((a) => c.add(a)))));
  self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== VERSAO).map((k) => caches.delete(k)))));
  self.clients.claim();
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const ehDado = e.request.url.includes('/data/');
  if (ehDado) { // rede primeiro, cache como reserva (salva cada estado visitado)
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          const c = r.clone();
          caches.open(VERSAO).then((x) => x.put(e.request, c));
          return r;
        })
        .catch(() => caches.match(e.request))
    );
  } else { // cache primeiro
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  }
});
