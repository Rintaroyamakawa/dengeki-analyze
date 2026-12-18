self.addEventListener('push', (event) => {
  let payload = {
    title: '✨ 今日のいちニコ',
    body: '今日のピックアップシーンをチェックしよう！',
    url: '/?ichiniko=1',
    icon: '/icon.png',
    badge: '/icon.png',
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      payload = {
        ...payload,
        ...parsed,
      };
    } catch {
      payload.body = event.data.text() || payload.body;
    }
  }

  const options = {
    requireInteraction: true,
    body: payload.body,
    icon: payload.icon,
    badge: payload.badge,
    data: {
      url: payload.url || '/?ichiniko=1',
    },
    tag: 'nicosuko-ichiniko',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/?ichiniko=1';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.focus();
          if ('navigate' in client) {
            return client.navigate(targetUrl);
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});