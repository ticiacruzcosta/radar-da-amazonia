// Service worker: permite abrir o site sem internet mantendo atualizações em dia
const VERSAO = 'radar-v36';
const ARQUIVOS = [
  './',
  'index.html',
  'css/style.css?v=36',
  'js/app.js?v=36',
  'js/charts.js?v=36',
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
  const url = e.request.url;
  const ehAssetPesado = url.includes('/img/') || url.includes('/icons/') || url.includes('chart.umd.js');

  if (ehAssetPesado) {
    // Cache primeiro para imagens, ícones e biblioteca Chart.js
    e.respondWith(caches.match(e.request).then((r) => r || fetch(e.request)));
  } else {
    // Rede primeiro com fallback para cache (garante atualizações e funciona offline)
    e.respondWith(
      fetch(e.request)
        .then((r) => {
          if (r && r.ok) {
            const c = r.clone();
            caches.open(VERSAO).then((x) => x.put(e.request, c));
          }
          return r;
        })
        .catch(() => caches.match(e.request))
    );
  }
});
