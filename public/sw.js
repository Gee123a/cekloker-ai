// CekLoker share target only. Intercepts POST /share, stores payload in Cache API, redirects.
// Mirrors SHARE_CACHE / keys in components/UploadBox.js — keep in sync.
const SHARE_CACHE = 'cekloker-share-v1';
const MAX_IMAGE = 5 * 1024 * 1024;
const MAX_TEXT = 5000;

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const redirect = (flag) => Response.redirect(new URL(`/?shared=${flag}`, self.location.origin).href, 303);

async function handleShare(request) {
  const form = await request.formData();
  const image = form.get('image');
  const text = [form.get('title'), form.get('text'), form.get('url')]
    .filter((v) => typeof v === 'string' && v.trim())
    .join('\n')
    .slice(0, MAX_TEXT);

  const cache = await caches.open(SHARE_CACHE);
  for (const key of await cache.keys()) await cache.delete(key);

  const hasFile = image instanceof File && image.size > 0;
  const imageOk = hasFile && image.type.startsWith('image/') && image.size <= MAX_IMAGE;
  if (!imageOk && !hasFile && !text) return redirect(0);

  if (imageOk) {
    await cache.put(
      `${self.location.origin}/__share/image`,
      new Response(image, { headers: { 'Content-Type': image.type } })
    );
  }
  // Teks tetap disimpan meski gambar ditolak (flag 2)
  await cache.put(
    `${self.location.origin}/__share/meta`,
    new Response(JSON.stringify({ fileName: imageOk ? image.name || 'screenshot.png' : '', text }), {
      headers: { 'Content-Type': 'application/json' },
    })
  );
  return redirect(hasFile && !imageOk ? 2 : 1);
}

self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'POST' || url.origin !== self.location.origin || url.pathname !== '/share') {
    return;
  }
  event.respondWith(handleShare(event.request).catch(() => redirect(0)));
});
