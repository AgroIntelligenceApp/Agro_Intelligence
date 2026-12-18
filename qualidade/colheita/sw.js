/* Service worker da Qualidade da Colheita (offline). Escopo: /qualidade/colheita/ */
const CACHE = 'agro-colheita-v4';
const ASSETS = [
  './lancamentos.html', './resumo.html', './dashboard.html', './relatorios.html', './configurar_faixas.html', './mapa_calor.html',
  './colheita.css', './colheita.js', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png',
  '../supabase.min.js', '../../config.js', '../../logo.png', '../modulo_qualidade_colheita.html'
];

// Instalação tolerante: um arquivo ausente não pode impedir o modo offline.
self.addEventListener('install', e => e.waitUntil((async () => {
  const c = await caches.open(CACHE);
  await Promise.all(ASSETS.map(async p => {
    try {
      const u = new URL(p, self.registration.scope);
      const r = await fetch(u, { cache: 'reload' });
      if (r.ok) await c.put(u, r);
    } catch (err) { console.warn('Colheita SW: não pré-carregou', p, err); }
  }));
  await self.skipWaiting();
})()));

self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k.startsWith('agro-colheita-') && k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

// Rede primeiro (até 4 s); sem rede ou com sinal fraco, usa o cache. Só trata GET do mesmo domínio.
self.addEventListener('fetch', e => {
  const r = e.request;
  if (r.method !== 'GET' || new URL(r.url).origin !== self.location.origin) return;
  e.respondWith((async () => {
    try {
      // Com sinal fraco a rede pode "pendurar": após 4 s usa a cópia salva no aparelho.
      const res = await Promise.race([fetch(r), new Promise((_, no) => setTimeout(() => no(new Error('timeout')), 4000))]);
      if (res && res.ok) { const c = await caches.open(CACHE); c.put(r, res.clone()); }
      return res;
    } catch (_) {
      const hit = await caches.match(r, { ignoreSearch: true });
      if (hit) return hit;
      if (r.mode === 'navigate') return (await caches.match(new URL('./lancamentos.html', self.registration.scope))) || new Response('Indisponível offline.', { status: 503 });
      return new Response('Arquivo indisponível offline.', { status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    }
  })());
});
