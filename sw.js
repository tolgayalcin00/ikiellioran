/* ikiellioran — ana ekrana eklenebilmesi (24 Aralık) ve gol bildirimi (26 Aralık) için service worker.
   Hiçbir şeyi önbelleğe almaz; veriler her zaman sunucudan gelir. Yalnızca bağlantı yokken sayfa açılırsa kısa bir uyarı gösterir. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
/* Gol bildirimi (26 Aralık): gelen istek içeriksizdir, yazı sunucudan sorulur. Sorulamazsa da bildirim gösterilir (iPhone boş geçilen bildirimde izni geri alır). */
self.addEventListener("push", (e) =>
  e.waitUntil(
    (async () => {
      let l = [];
      try {
        const s = await self.registration.pushManager.getSubscription();
        const r = await fetch("api.php?a=golal", { method: "POST", body: JSON.stringify({ e: s.endpoint }), cache: "no-store" });
        l = (await r.json()).l || [];
      } catch (er) {}
      if (!l.length) l = [{ id: 0, mac: "", b: "Önerilen maçta gol", m: "Skoru görmek için dokun." }];
      for (const x of l) await self.registration.showNotification(x.b, { body: x.m, tag: "gol-" + x.id, icon: "icon-192.png?v=7", data: x.mac ? "mac-" + x.mac : "oneriler" });
    })(),
  ),
);
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const u = new URL("./#" + (e.notification.data || "oneriler"), self.registration.scope).href;
  e.waitUntil(
    (async () => {
      const w = (await self.clients.matchAll({ type: "window", includeUncontrolled: true })).find((c) => c.url.startsWith(self.registration.scope));
      if (!w) return self.clients.openWindow(u);
      await w.focus();
      w.postMessage({ git: e.notification.data || "oneriler" });
    })(),
  );
});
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
