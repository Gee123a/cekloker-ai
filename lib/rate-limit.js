// ponytail: penghitung di memori, cukup untuk 1 instance PM2. Multi-instance butuh Redis.
const hits = new Map();

export function limited(request, name, max, windowMs, now = Date.now()) {
  if (process.env.RATE_LIMIT === 'off') return false;
  // x-real-ip diisi Nginx; entri terakhir x-forwarded-for tidak bisa dipalsukan klien
  const ip = request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',').pop().trim() || 'local';
  const key = `${name}:${ip}`;
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= max) return true;
  recent.push(now);
  if (hits.size > 5000) hits.clear();
  hits.set(key, recent);
  return false;
}
