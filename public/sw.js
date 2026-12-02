// Retire the report portal's service worker on devices where it was installed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith("bao-cao-shell-")).map((key) => caches.delete(key)));
    await self.registration.unregister();
  })());
});
