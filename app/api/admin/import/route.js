import { NextResponse } from 'next/server';
import {
  MAX_IMAGE_BYTES,
  allowed,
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

function guarded(handler) {
  return async (request) => {
    if (!allowed(request.headers, { api: true })) return new NextResponse(null, { status: 404 });
    try {
      const form = await request.formData();
      const file = form.get('image');
      if (!file?.arrayBuffer) return json({ error: 'Missing image' }, 400);
      if (file.size > MAX_IMAGE_BYTES) return json({ error: 'Image is larger than 5 MB' }, 413);
      return await handler(form, Buffer.from(await file.arrayBuffer()), file.name);
    } catch (err) {
      return json({ error: err?.message || 'Unknown error' }, err?.status || 500);
    }
  };
}

// Baca screenshot: cek duplikat, lalu OCR lokal. Tidak menyimpan apa pun.
export const POST = guarded(async (form, image, name) => {
  imageExt(image);
  const hash = sha256(image);
  const db = getSupabaseClient();
  let warning = db ? '' : 'Saving is unavailable: no database configured.';
  if (db) {
    const { data, error } = await findImport(db, hash);
    if (error) warning = `Saving is unavailable: ${error.message}`;
    else if (data) return json({ imported: true, sha256: hash });
  }
  const text = await ocrImage(image);
  return json({ sha256: hash, text, ...entitiesFrom(text), platform: guessPlatform(name), warning });
});

export const PUT = guarded(async (form, image) => {
  const db = getSupabaseClient();
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY || !db) {
    return json({ error: 'Saving needs Supabase with SUPABASE_SERVICE_ROLE_KEY. Nothing was written.' }, 503);
  }
  let meta;
  try {
    meta = JSON.parse(form.get('meta'));
  } catch {
    return json({ error: 'Invalid meta JSON' }, 400);
  }
  return json(await saveImport(db, image, meta));
});
