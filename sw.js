const CACHE_NAME = 'morralla-cache-v72'; // v72: Registro más corto: categoría, cuenta y guardar siempre a la vista

const urlsToCache = [
    './',
    './index.html',
    './manifest.json',
    './logo.svg',
    './icon-192x192.png',
    './icon-512x512.png',
    './logos/alcancia.svg',
    './logos/efectivo.svg',
    './css/base.css',
    './css/clasico.css',
    './css/components.css',
    './css/cristal.css',
    './css/neumorfismo.css',
    './css/papercut.css',
    './css/tokens.css',
    './css/views.css',
    './js/app.js',
    './js/components/apartados.js',
    './js/components/biblioteca-cuentas.js',
    './js/components/capas.js',
    './js/components/detalle-tx.js',
    './js/components/efectos.js',
    './js/components/formularios.js',
    './js/components/gestos.js',
    './js/components/graficas.js',
    './js/components/novedades.js',
    './js/components/piezas.js',
    './js/components/por-revisar.js',
    './js/components/registro.js',
    './js/components/resumen-mes.js',
    './js/components/tlaco.js',
    './js/core/actions.js',
    './js/core/db.js',
    './js/core/eventos.js',
    './js/core/router.js',
    './js/core/store.js',
    './js/domain/analisis.js',
    './js/domain/apartados.js',
    './js/domain/applepay.js',
    './js/domain/autocategoria.js',
    './js/domain/bloques.js',
    './js/domain/buscar.js',
    './js/domain/calculadora.js',
    './js/domain/calendario.js',
    './js/domain/categorias.js',
    './js/domain/compra.js',
    './js/domain/conciliar.js',
    './js/domain/consejos.js',
    './js/domain/fechas.js',
    './js/domain/historias.js',
    './js/domain/instituciones.js',
    './js/domain/migracion.js',
    './js/domain/msi.js',
    './js/domain/notificaciones.js',
    './js/domain/plazos.js',
    './js/domain/proyeccion.js',
    './js/domain/recordatorios.js',
    './js/domain/recurrentes.js',
    './js/domain/retos.js',
    './js/domain/saldos.js',
    './js/domain/salud.js',
    './js/domain/suscripciones.js',
    './js/domain/tarjetas.js',
    './js/domain/terceros.js',
    './js/domain/topes.js',
    './js/firebase-init.js',
    './js/lib/apariencia.js',
    './js/lib/compartir.js',
    './js/lib/demo-data.js',
    './js/lib/exportar.js',
    './js/lib/format.js',
    './js/lib/icons.js',
    './js/lib/push.js',
    './js/views/acceso.js',
    './js/views/ajustes.js',
    './js/views/analisis.js',
    './js/views/buscar.js',
    './js/views/calendario.js',
    './js/views/comprar.js',
    './js/views/conciliar.js',
    './js/views/cuenta.js',
    './js/views/cuentas.js',
    './js/views/inicio.js',
    './js/views/mas.js',
    './js/views/movimientos.js',
    './js/views/planear.js',
    './js/views/retos.js',
    './js/views/te-deben.js',
];

// Ciclo de actualización:
// 1. Al publicar, se cambia CACHE_NAME; el navegador detecta que sw.js
//    cambió e instala este service worker nuevo, que descarga la versión
//    completa en su propia caché (sin tocar la que se está usando).
// 2. El nuevo queda "en espera" y la app muestra el aviso "Actualizar".
// 3. Al tocarlo, la app manda SKIP_WAITING: el nuevo se activa, borra las
//    cachés anteriores y la app se recarga ya con la versión nueva.

self.addEventListener('install', (event) => {
    // cache: 'reload' evita copiar archivos viejos de la caché HTTP.
    event.waitUntil(caches.open(CACHE_NAME).then(cache =>
        cache.addAll(urlsToCache.map(url => new Request(url, { cache: 'reload' })))));
});

self.addEventListener('message', (event) => {
    if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches.keys()
            .then(nombres => Promise.all(nombres.filter(n => n.startsWith('morralla-') && n !== CACHE_NAME).map(n => caches.delete(n))))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', (event) => {
    const req = event.request;
    if (req.method !== 'GET') return;
    const url = new URL(req.url);
    // Firebase (datos y sesión) y el servidor de avisos siempre van directo a la red.
    if (/firebaseio\.com|googleapis\.com\/identitytoolkit|securetoken|workers\.dev/.test(url.href)) return;

    if (url.origin === self.location.origin) {
        // Archivos de la app: siempre de la versión instalada, para no mezclar
        // versiones. Las actualizaciones llegan con un service worker nuevo.
        event.respondWith(
            caches.match(req, { ignoreSearch: true }).then(enCache => enCache || fetch(req).then(resp => {
                if (resp.ok) { const copia = resp.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copia)); }
                return resp;
            }))
        );
        return;
    }

    // Librerías externas (CDN, fuentes): rápido desde caché y se refrescan en segundo plano.
    event.respondWith(
        caches.match(req).then(enCache => {
            const red = fetch(req).then(resp => {
                if (resp.ok || resp.type === 'opaque') { const copia = resp.clone(); caches.open(CACHE_NAME).then(c => c.put(req, copia)); }
                return resp;
            }).catch(() => enCache);
            return enCache || red;
        })
    );
});

// ---------- Avisos (Web Push desde el Worker de Cloudflare) ----------
self.addEventListener('push', (event) => {
    let m = {};
    try { m = event.data ? event.data.json() : {}; } catch { m = { title: 'Morralla', body: event.data?.text() || '' }; }
    event.waitUntil(self.registration.showNotification(m.title || 'Morralla', {
        body: m.body || '',
        icon: 'icon-192x192.png',
        badge: 'icon-192x192.png',
        tag: m.tag || undefined,
        data: { url: (m.data && m.data.url) || '#/inicio' },
    }));
});

// Al tocar el aviso: abre (o enfoca) Morralla en la pantalla que corresponde.
self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const ruta = event.notification.data?.url || '#/inicio';
    const destino = new URL(`./${ruta.startsWith('#') ? ruta : '#/inicio'}`, self.registration.scope).href;
    event.waitUntil((async () => {
        const ventanas = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const abierta = ventanas.find(v => v.url.startsWith(self.registration.scope));
        if (abierta) { await abierta.focus(); return abierta.navigate(destino).catch(() => abierta.postMessage({ tipo: 'navegar', ruta })); }
        return self.clients.openWindow(destino);
    })());
});
