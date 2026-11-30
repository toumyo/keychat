// Deliberately no offline app cache: clients must load the current security release.
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
  const lang = self.navigator.language || 'en';
  const body = lang.startsWith('zh') ? '有新邀请' : lang.startsWith('ja') ? '新しい招待があります' : 'New invitation';
  event.waitUntil(self.registration.showNotification('KeyChat',{ body,tag:'keychat-invitation',icon:'/icon.svg',data:{ url:'/' } }));
});
self.addEventListener('notificationclick',event=>{
  event.notification.close();
  event.waitUntil((async()=>{ const windows = await self.clients.matchAll({ type:'window',includeUncontrolled:true }); for (const client of windows) if (new URL(client.url).origin === self.location.origin) return client.focus(); return self.clients.openWindow('/'); })());
});
