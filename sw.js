/* ikiellioran — ana ekrana eklenebilmesi için en küçük service worker (24 Aralık).
   Hiçbir şeyi önbelleğe almaz; veriler her zaman sunucudan gelir. Yalnızca bağlantı yokken sayfa açılırsa kısa bir uyarı gösterir. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(
    fetch(e.request).catch(
      () =>
        new Response(
          '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>ikiellioran</title><body style="margin:0;display:grid;place-items:center;min-height:100vh;background:#F4F0E8;color:#2A2621;font:16px system-ui,sans-serif;text-align:center;padding:24px"><div><b>İnternet bağlantısı yok</b><p style="color:#6A6258">Bağlantı gelince sayfayı yenile.</p></div></body></html>',
          { headers: { "Content-Type": "text/html; charset=utf-8" } },
        ),
    ),
  );
});
