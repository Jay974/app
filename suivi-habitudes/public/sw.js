// Notifications + page de secours hors connexion. Aucune donnée personnelle n'est mise en cache.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
self.addEventListener("fetch", (e) => {
  if (e.request.mode !== "navigate") return;
  e.respondWith(fetch(e.request).catch(() => new Response(
    '<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Hors connexion</title><body style="margin:0;min-height:100vh;display:grid;place-content:center;background:#11191f;color:#ede9e0;font:18px/1.5 system-ui;text-align:center;padding:24px"><h1 style="margin:0">Pas de réseau</h1><p>Ton cairn n\'a pas bougé. Reviens dès que tu captes.</p></body></html>',
    { headers: { "Content-Type": "text/html; charset=utf-8" } })));
});
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "Une pierre t'attend", { body: d.body || "", icon: "/icons/icon-192.png", badge: "/icons/badge-96.png", tag: "rappel", data: { url: d.url || "/app/aujourdhui" } }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window" }).then((w) => (w[0] ? w[0].focus().then((c) => c.navigate(e.notification.data.url)) : self.clients.openWindow(e.notification.data.url))));
});
