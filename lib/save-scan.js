import { randomUUID } from 'node:crypto';
import { imageExt } from './admin-import.js';

/** Screenshot milik user login ke bucket privat, folder = user id. Gagal -> null, log tetap tersimpan. */
async function uploadImage(supabase, userId, base64) {
  try {
    const buffer = Buffer.from(base64, 'base64');
    const ext = imageExt(buffer);
    const path = `${userId}/${randomUUID()}.${ext}`;
    const { error } = await supabase.storage
      .from('scan-images')
      .upload(path, buffer, { contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}` });
    if (error) throw error;
    return path;
  } catch (err) {
    console.warn('scan-images:', err?.message);
    return null;
  }
}

/**
 * Simpan log scan. Bila ada token login yang sah, scan (dan gambarnya) ditautkan ke user untuk /riwayat.
 * Gambar tamu tidak pernah disimpan.
 */
export async function saveScan(supabase, token, row, imageBase64) {
  if (token) {
    const { data } = await supabase.auth.getUser(token);
    const user = data?.user;
    if (user?.email) {
      // scam_scans.user_id merujuk profiles: pastikan barisnya ada tanpa menimpa yang lama
      const { error } = await supabase
        .from('profiles')
        .upsert({ id: user.id, email: user.email }, { onConflict: 'id', ignoreDuplicates: true });
      if (error) console.warn('profiles:', error.message);
      else {
        row.user_id = user.id;
        const path = imageBase64 && (await uploadImage(supabase, user.id, imageBase64));
        if (path) row.image_storage_path = path;
      }
    }
  }
  const { error } = await supabase.from('scam_scans').insert([row]);
  if (error) console.warn('scam_scans:', error.message);
}
