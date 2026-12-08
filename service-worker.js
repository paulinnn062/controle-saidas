// Service worker: guarda os arquivos do app para abrir sem internet.
// A CADA PUBLICAÇÃO: aumentar VERSAO (igual a js/version.js) — o teste versao.test.js confere.
// Novo arquivo no app? Coloque em ARQUIVOS — o teste confere se nenhum ficou de fora.
const VERSAO = '1.6.0';
const PREFIXO = 'controle-saidas-';
const CACHE = PREFIXO + VERSAO;

const ARQUIVOS = [
  './',
  './index.html',
  './manifest.json',
  './css/style.css',
  './js/app.js',
  './js/db.js',
  './js/fotos.js',
  './js/pedidos.js',
  './js/ui.js',
  './js/version.js',
  './js/atualizacao.js',
  './js/backup.js',
  './js/icones.js',
  './js/zoom.js',
  './js/camera.js',
  './js/lentes.js',
  './js/pdf.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
];

self.addEventListener('install', (evento) => {
  evento.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: 'reload' ignora o cache HTTP, para não guardar arquivo de versão antiga.
      cache.addAll(ARQUIVOS.map((url) => new Request(url, { cache: 'reload' })))),
  );
  // Não chama skipWaiting aqui: a versão nova só assume quando o usuário tocar em "Atualizar".
});

self.addEventListener('activate', (evento) => {
  evento.waitUntil((async () => {
    // Apaga só caches de ARQUIVOS de versões antigas. Os dados (IndexedDB) não são tocados.
    for (const nome of await caches.keys()) {
      if (nome.startsWith(PREFIXO) && nome !== CACHE) await caches.delete(nome);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('message', (evento) => {
  if (evento.data?.tipo === 'ATUALIZAR') self.skipWaiting();
  if (evento.data?.tipo === 'VERSAO') evento.ports[0]?.postMessage(VERSAO);
});

self.addEventListener('fetch', (evento) => {
  const req = evento.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;

  evento.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // Abrir o app (qualquer endereço dentro dele) => index.html guardado.
    if (req.mode === 'navigate') {
      return (await cache.match('./index.html')) || fetch(req);
    }
    return (await cache.match(req, { ignoreSearch: true })) || fetch(req);
  })());
});
