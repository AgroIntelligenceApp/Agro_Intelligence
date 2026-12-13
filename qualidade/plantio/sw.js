
const CACHE_NAME = 'agro-plantio-v2';

const ASSETS = [
    './lancamentos.html',
    './resumo.html',
    './relatorios.html',
    './mapa_calor.html',
    './plantio.css',
    './plantio.js',
    './manifest.webmanifest',
    '../modulo_qualidade.html'
];

// Instala a nova versão e prepara os arquivos atualizados.
self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME)
            .then(cache => cache.addAll(ASSETS))
            .then(() => self.skipWaiting())
    );
});

// Remove o cache antigo e ativa a nova versão.
self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key => key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

// Busca primeiro a versão atualizada na rede.
// Se estiver sem internet, utiliza a cópia armazenada.
self.addEventListener('fetch', event => {
    const request = event.request;

    if (
        request.method !== 'GET' ||
        new URL(request.url).origin !== self.location.origin
    ) {
        return;
    }

    event.respondWith(
        fetch(request)
            .then(response => {
                if (response && response.ok) {
                    const copy = response.clone();

                    caches.open(CACHE_NAME)
                        .then(cache => cache.put(request, copy));
                }

                return response;
            })
            .catch(async () => {
                const cached = await caches.match(request);

                if (cached) {
                    return cached;
                }

                if (request.mode === 'navigate') {
                    return caches.match('./lancamentos.html');
                }

                return new Response(
                    'Arquivo indisponível offline.',
                    {
                        status: 503,
                        headers: {
                            'Content-Type': 'text/plain; charset=utf-8'
                        }
                    }
                );
            })
    );
});
