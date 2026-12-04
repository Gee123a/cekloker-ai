import test from 'node:test';
import assert from 'node:assert/strict';
import { saveScan } from '../lib/save-scan.js';

const PNG = Buffer.from('89504e470d0a1a0a00000000', 'hex').toString('base64');

function fake({ user, uploadError = null }) {
  const log = { uploads: [], rows: [] };
  const db = {
    auth: { getUser: async () => ({ data: { user } }) },
    from: () => ({ upsert: async () => ({}), insert: async (r) => (log.rows.push(...r), {}) }),
    storage: { from: () => ({ upload: async (path) => (log.uploads.push(path), { error: uploadError }) }) },
  };
  return { db, log };
}

test('screenshot user login disimpan di folder miliknya', async () => {
  const { db, log } = fake({ user: { id: 'u1', email: 'a@b.c' } });
  await saveScan(db, 'token', {}, PNG);
  assert.match(log.uploads[0], /^u1\/.+\.png$/);
  assert.equal(log.rows[0].image_storage_path, log.uploads[0]);
});

test('gambar tamu tidak pernah disimpan', async () => {
  const { db, log } = fake({ user: null });
  await saveScan(db, undefined, {}, PNG);
  assert.equal(log.uploads.length, 0);
  assert.equal(log.rows.length, 1);
});

test('upload gagal: log scan tetap tersimpan tanpa gambar', async () => {
  const { db, log } = fake({ user: { id: 'u1', email: 'a@b.c' }, uploadError: { message: 'Bucket not found' } });
  await saveScan(db, 'token', {}, PNG);
  assert.equal(log.rows[0].user_id, 'u1');
  assert.equal(log.rows[0].image_storage_path, undefined);
});
