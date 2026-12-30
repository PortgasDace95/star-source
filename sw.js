/* Meldungen, auch wenn die Seite zu ist. Die Push-Nachricht selbst ist leer, der Inhalt kommt aus der Datenbank. */
self.window = self; importScripts('online-config.js');
self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
const T = {
  de: { on: n => n + ' ist online', inv: n => n + ' lädt dich ein', msg: n => 'Neue Nachricht von ' + n, test: () => 'Die Benachrichtigungen funktionieren.', any: 'Es gibt etwas Neues.' },
  en: { on: n => n + ' is online', inv: n => n + ' invites you', msg: n => 'New message from ' + n, test: () => 'Notifications are working.', any: 'There is something new.' },
};
self.addEventListener('push', e => e.waitUntil((async () => {
  const L = T[(self.navigator.language || 'de').slice(0, 2) === 'de' ? 'de' : 'en'], C = self.SS_ONLINE || {}; let l = [];
  try {
    const s = await self.registration.pushManager.getSubscription(), h = { apikey: C.key, 'Content-Type': 'application/json' }; if (/^eyJ/.test(C.key)) h.Authorization = 'Bearer ' + C.key;
    const r = await fetch(C.url.replace(/\/+$/, '') + '/rest/v1/rpc/ss_note', { method: 'POST', headers: h, body: JSON.stringify({ p_ep: s.endpoint }) }); if (r.ok) l = await r.json();
  } catch (x) { l = []; }
  const o = { icon: 'icon-192.png', badge: 'icon-192.png' };
  if (!Array.isArray(l) || !l.length) { await self.registration.showNotification('Star Source', Object.assign({ body: L.any, tag: 'neu' }, o)); return; }
  for (const n of l.slice(-4)) await self.registration.showNotification('Star Source', Object.assign({ body: (L[n.k] || (() => L.any))(n.n), tag: n.k + n.n }, o));
})()));
self.addEventListener('notificationclick', e => { e.notification.close(); e.waitUntil((async () => { const w = await self.clients.matchAll({ type: 'window', includeUncontrolled: true }); if (w[0]) return w[0].focus(); return self.clients.openWindow('./'); })()); });
