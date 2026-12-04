import { NextResponse } from 'next/server';
import {
  MAX_BODY_BYTES,
  MAX_IMAGE_BYTES,
  authorize,
  entitiesFrom,
  findImport,
  guessPlatform,
  imageExt,
  ocrImage,
  saveImport,
  sha256,
} from '../../../../lib/admin-import';
import { getSupabaseClient } from '../../../../lib/backend';

export const runtime = 'nodejs';

const json = (body, status = 200) => NextResponse.json(body, { status });

// Auth dan batas ukuran dicek sebelum body dibaca
function guarded(handler) {
  return async (request) => {
    try {
      const db = getSupabaseClient();
      await authorize(request, db);
      if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
        return json({ error: 'Request is too large' }, 413);
      }
      const form = await request.formData();
      const file = form.get('image');
      if (!file?.arrayBuffer) return json({ error: 'Missing image' }, 400);
      if (file.size > MAX_IMAGE_BYTES) return json({ error: 'Image is larger than 5 MB' }, 413);
      return await handler(db, form, Buffer.from(await file.arrayBuffer()), file.name);
    } catch (err) {
      if (err?.status) return json({ error: err.message }, err.status);
      // Pesan error tak terduga bisa memuat path server
      console.error('admin import:', err);
      return json({ error: 'Server error. Check the server log.' }, 500);
    }
  };
}

// Baca screenshot: cek duplikat, lalu OCR lokal. Tidak menyimpan apa pun.
export const POST = guarded(async (db, form, image, name) => {
  imageExt(image);
  const hash = sha256(image);
  const { data, error } = await findImport(db, hash);
  if (data) return json({ imported: true, sha256: hash });
  const warning = error ? `Saving is unavailable: ${error.message}` : '';
  const text = await ocrImage(image);
  return json({ sha256: hash, text, ...entitiesFrom(text), platform: guessPlatform(name), warning });
});

export const PUT = guarded(async (db, form, image) => {
  let meta;
  try {
    meta = JSON.parse(form.get('meta'));
  } catch {
    return json({ error: 'Invalid meta JSON' }, 400);
  }
  return json(await saveImport(db, image, meta));
});
