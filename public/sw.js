self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('push', (event) => {
  let payload = {
    title: '✨ 今日のいちニコ',
    body: '今日のピックアップシーンをチェックしよう！',
    url: '/?ichiniko=1&play=1',
    icon: '/icon.png?v=6',
    badge: '/badge-96.png?v=2',
    tag: 'nicosuko-ichiniko',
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
      url: payload.url || '/?ichiniko=1&play=1',
    },
    tag: payload.tag || 'nicosuko-ichiniko',
    renotify: true,
  };

  event.waitUntil(self.registration.showNotification(payload.title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const rawUrl = event.notification?.data?.url || '/?ichiniko=1&play=1';
  const targetUrl = new URL(rawUrl, self.location.origin).href;

  event.waitUntil(
    self.clients
      .matchAll({ type: 'window', includeUncontrolled: true })
      .then(async (clientList) => {
        // 設定画面や管理画面を開いているタブは上書きせず、トップ画面の既存タブを優先再利用する
        const reusableClient = clientList.find((c) => {
          try {
            const u = new URL(c.url);
            return (
              u.origin === self.location.origin &&
              u.pathname === '/'
            );
          } catch {
            return false;
          }
        });

        if (reusableClient && 'focus' in reusableClient) {
          await reusableClient.focus();
          if ('navigate' in reusableClient) {
            try {
              return await reusableClient.navigate(targetUrl);
            } catch {
              // navigate 非対応または失敗時は新規ウィンドウへフォールバック
            }
          }
        }

        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
        return undefined;
      })
  );
});