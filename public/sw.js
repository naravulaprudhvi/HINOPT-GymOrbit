const cacheName='gymorbit-public-v1'
self.addEventListener('install',event=>event.waitUntil(caches.open(cacheName).then(c=>c.add('/offline.html'))))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
self.addEventListener('fetch',event=>{if(event.request.mode==='navigate'&&new URL(event.request.url).origin===self.location.origin)event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')))})
self.addEventListener('push',event=>{const tag=event.data?.json()?.tag||'gymorbit';event.waitUntil(self.registration.showNotification('GymOrbit',{body:'Open your gym workspace for an update.',icon:'/icon-192.png',tag}))})
self.addEventListener('notificationclick',event=>{event.notification.close();event.waitUntil(clients.openWindow('/?view=notifications'))})
