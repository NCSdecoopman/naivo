const CACHE_NAME = 'naivo-cache-v2';

// On ne met en cache que les ressources critiques de base.
// Le reste sera mis en cache dynamiquement via stale-while-revalidate.
const PRECACHE_ASSETS = [
    '/',
    '/manifest.webmanifest',
    '/logo/naivo-light.svg',
    '/logo/flocon-white.svg'
];

// Seuls les fichiers du site lui-même sont mis en cache : jamais les données (prévisions, webcams,
// stations, tuiles…), qui seraient affichées périmées sans que rien ne le signale.
const STATIC_ASSET = /\.(js|css|svg|png|webp|ico|woff2?|webmanifest)$/;

self.addEventListener('install', (event) => {
    self.skipWaiting();
    event.waitUntil(
        caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE_ASSETS))
    );
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys().then((cacheNames) => {
            return Promise.all(
                cacheNames
                    .filter((name) => name !== CACHE_NAME)
                    .map((name) => caches.delete(name))
            );
        })
    );
    self.clients.claim();
});

self.addEventListener('fetch', (event) => {
    const url = new URL(event.request.url);

    // Bypasser le cache en développement (localhost) pour éviter de bloquer le HMR (WebSocket)
    // et les outils de développement.
    if (url.hostname === 'localhost' || url.hostname === '127.0.0.1' || !url.protocol.startsWith('http')) {
        return;
    }

    // On ne met en cache que les requêtes GET (le cache.put ne supporte pas POST, etc.)
    if (event.request.method !== 'GET') {
        return;
    }

    if (url.origin !== self.location.origin) {
        return;
    }

    // Stratégie pour les pages HTML (Navigation) : Network First
    if (event.request.mode === 'navigate') {
        event.respondWith(
            fetch(event.request)
                .then((response) => {
                    if (response.status === 200) {
                        const copy = response.clone();
                        caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                    }
                    return response;
                })
                .catch(() => caches.match(event.request))
        );
        return;
    }

    if (!STATIC_ASSET.test(url.pathname)) {
        return;
    }

    // Fichiers du site (images, JS, CSS) : Stale-While-Revalidate
    event.respondWith(
        caches.match(event.request).then((cachedResponse) => {
            const fetchPromise = fetch(event.request).then((networkResponse) => {
                if (networkResponse && networkResponse.status === 200) {
                    const copy = networkResponse.clone();
                    caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
                }
                return networkResponse;
            });
            if (cachedResponse) {
                fetchPromise.catch(() => {}); // hors ligne : la copie suffit
                return cachedResponse;
            }
            return fetchPromise;
        })
    );
});
