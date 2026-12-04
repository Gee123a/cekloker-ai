import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { classifyTags, lookupFraud, lookupNew, readFlags, saveFlag } from '../lib/getcontact.js';

const tags = (...list) => ({ result: { tags: list.map((tag) => ({ tag })) } });
const dir = mkdtempSync(join(tmpdir(), 'getcontact-test-'));
const file = join(dir, 'flags.json');
process.env.GETCONTACT_FLAGS_FILE = file;

const body = tags('PENIPU loker', 'Budi_Scammer', 'Budi Kantor');
const fake = async () => ({ stdout: JSON.stringify(body) });

test('kategori cocok sebagai kata utuh, case-insensitive', () => {
  const cases = {
    'PENIPU loker': ['penipuan'],
    'Budi_Scammer': ['penipuan'],
    'tukang tipu': ['penipuan'],
    'apk.palsu': ['penipuan'],
    'judi online': ['judi'],
    'Slot-Gacor': ['judi'],
    'pinjol ilegal': ['pinjaman'],
    'Debt.Collector': ['pinjaman'],
    SPAM: ['spam'],
    'jangan angkat': ['spam'],
  };
  for (const [tag, cats] of Object.entries(cases)) {
    assert.deepEqual(classifyTags(tags(tag)).categories, cats, tag);
  }
});

test('nama biasa tidak dianggap penipuan', () => {
  const r = classifyTags(tags('Nama Contoh', 'Slamet', 'Judika', 'Modusi', 'Budi Kantor'));
  assert.deepEqual(r, { fraudTags: 0, words: [], categories: [] });
});

test('hanya kata kamus yang keluar, bukan teks tag', () => {
  assert.deepEqual(classifyTags(body), { fraudTags: 2, words: ['penipu', 'scammer'], categories: ['penipuan'] });
  assert.equal(classifyTags({}), null);
});

test('mati secara default', async () => {
  delete process.env.GETCONTACT_ENABLED;
  assert.equal(await lookupFraud('081200000001', fake), null);
});

test('lookup: tidak membocorkan tag ke file, pakai cache, kuota harian', async () => {
  process.env.GETCONTACT_ENABLED = '1';
  process.env.GETCONTACT_DAILY_LIMIT = '1';
  const want = { fraudTags: 2, words: ['penipu', 'scammer'], categories: ['penipuan'] };
  assert.deepEqual(await lookupFraud('081234567890', fake), want);
  assert.deepEqual(await lookupFraud('+6281234567890', fake), want); // cache, tanpa kuota
  assert.equal(await lookupFraud('081299999999', fake), null); // kuota habis

  const raw = readFileSync(file, 'utf8');
  assert.doesNotMatch(raw, /Budi|Kantor|loker|Contoh/);
  assert.equal(statSync(file).mode & 0o777, 0o600);
  const rows = JSON.parse(raw);
  assert.equal(rows.length, 1);
  assert.deepEqual(Object.keys(rows[0]).sort(), ['categories', 'checkedAt', 'fraudTags', 'phone', 'words']);
});

test('gagal tulis file tidak memutus lookup', async () => {
  const blocker = join(dir, 'blocker');
  writeFileSync(blocker, 'x');
  process.env.GETCONTACT_FLAGS_FILE = join(blocker, 'flags.json');
  process.env.GETCONTACT_DAILY_LIMIT = '5';
  assert.deepEqual(await lookupFraud('081255550000', fake), { fraudTags: 2, words: ['penipu', 'scammer'], categories: ['penipuan'] });
  process.env.GETCONTACT_FLAGS_FILE = file;
});

test('nomor yang sama tidak diduplikasi', async () => {
  const f = join(dir, 'dedupe.json');
  await saveFlag('6281111', { fraudTags: 1, words: ['tipu'], categories: ['penipuan'] }, f);
  await saveFlag('6281111', { fraudTags: 3, words: ['judol'], categories: ['judi'] }, f);
  const rows = JSON.parse(readFileSync(f, 'utf8'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].fraudTags, 3);
  assert.deepEqual(rows[0].categories, ['judi']);
});

// Fake klien Supabase: mencatat upsert, tanpa jaringan
const fakeDb = (error = null) => {
  const calls = [];
  return {
    calls,
    from: (table) => ({
      select: () => ({ eq: () => Promise.resolve({ data: [], error: null }) }),
      upsert: (row, opts) => {
        calls.push({ table, row, opts });
        return Promise.resolve({ error });
      },
    }),
  };
};
const waitForFile = async (path) => {
  for (let i = 0; i < 100 && !existsSync(path); i++) await new Promise((r) => setTimeout(r, 10));
};

test('db: upsert ke getcontact_flags tanpa teks tag', async () => {
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const db = fakeDb();
  const r = await lookupFraud('081277770001', fake, db);
  assert.deepEqual(r, { fraudTags: 2, words: ['penipu', 'scammer'], categories: ['penipuan'] });
  const flagCalls = db.calls.filter((c) => c.table === 'getcontact_flags');
  assert.equal(flagCalls.length, 1);
  const { row, opts } = flagCalls[0];
  assert.deepEqual(opts, { onConflict: 'phone' });
  assert.deepEqual(Object.keys(row).sort(), ['categories', 'checked_at', 'fraud_tags', 'phone', 'words']);
  assert.equal(row.phone, '081277770001');
  assert.equal(row.fraud_tags, 2);
  assert.deepEqual(row.words, ['penipu', 'scammer']);
  assert.doesNotMatch(JSON.stringify(flagCalls), /Budi|Kantor|loker|Contoh/);
});

test('db: error upsert jatuh ke file lokal', async () => {
  const f = join(dir, 'fallback.json');
  process.env.GETCONTACT_FLAGS_FILE = f;
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const db = fakeDb({ message: 'boom 081277770002' });
  const r = await lookupFraud('081277770002', fake, db);
  assert.equal(r.fraudTags, 2);
  await waitForFile(f);
  const rows = JSON.parse(readFileSync(f, 'utf8'));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].phone, '081277770002');
  process.env.GETCONTACT_FLAGS_FILE = file;
});

test('db: tanpa klien (tanpa service key) pakai file lokal', async () => {
  const f = join(dir, 'nodb.json');
  process.env.GETCONTACT_FLAGS_FILE = f;
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  await lookupFraud('081277770003', fake);
  assert.equal(JSON.parse(readFileSync(f, 'utf8'))[0].phone, '081277770003');
  process.env.GETCONTACT_FLAGS_FILE = file;
});

test('db: fraudTags 0 tidak menulis apa pun', async () => {
  const f = join(dir, 'clean.json');
  process.env.GETCONTACT_FLAGS_FILE = f;
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const db = fakeDb();
  const clean = async () => ({ stdout: JSON.stringify(tags('Nama Contoh')) });
  const r = await lookupFraud('081277770004', clean, db);
  assert.deepEqual(r, { fraudTags: 0, words: [], categories: [] });
  assert.deepEqual(db.calls.map((c) => c.table), ['getcontact_tags']);
  assert.equal(existsSync(f), false);
  process.env.GETCONTACT_FLAGS_FILE = file;
});

// Fake baca: mencatat query select().in(), tanpa jaringan
const fakeReadDb = (rows = [], error = null, throws = false) => {
  const seen = {};
  return {
    seen,
    from: (table) => ({
      select: (cols) => ({
        in: (col, keys) => {
          if (throws) throw new Error('network 081200000009');
          Object.assign(seen, { table, cols, col, keys });
          return Promise.resolve({ data: rows, error });
        },
      }),
    }),
  };
};

test('readFlags: normalisasi nomor, dedup, hanya kolom flag', async () => {
  const row = { phone: '081277770001', fraud_tags: 2, categories: ['penipuan'] };
  const db = fakeReadDb([row]);
  assert.deepEqual(await readFlags(db, ['+6281277770001', '081277770001', 'bukan nomor']), [row]);
  assert.equal(db.seen.table, 'getcontact_flags');
  assert.equal(db.seen.col, 'phone');
  assert.deepEqual(db.seen.keys, ['081277770001']);
  assert.doesNotMatch(db.seen.cols, /words|checked_at/);
});

test('readFlags: [] tanpa db, tanpa nomor valid, error, tabel hilang, atau throw', async () => {
  assert.deepEqual(await readFlags(null, ['081277770001']), []);
  assert.deepEqual(await readFlags(fakeReadDb([{ phone: 'x' }]), ['bukan nomor']), []);
  assert.deepEqual(await readFlags(fakeReadDb([], { message: 'relation does not exist' }), ['081277770001']), []);
  assert.deepEqual(await readFlags(fakeReadDb([{ phone: 'x' }], null, true), ['081277770001']), []);
  assert.deepEqual(await readFlags(undefined, undefined), []);
});

test('scan: skor tidak membaca flag GetContact, auto-save tetap dari skor AI', () => {
  const src = readFileSync(new URL('../app/api/scan/route.js', import.meta.url), 'utf8');
  const scoreLine = src.split('\n').find((l) => /^\s*const score = /.test(l));
  assert.ok(scoreLine, 'baris skor ada');
  assert.doesNotMatch(scoreLine, /extFlags|readFlags/);
  assert.match(src, /if \(base64Data && aiScore >= 85\)/);
  // Lookup hanya lewat lookupNew (dibatasi 3 per scan), tidak pernah langsung
  assert.match(src, /if \(getcontactEnabled\(\)\) extFlags\.push/);
  assert.doesNotMatch(src, /lookupFraud/);
});

test('semua tag mentah tersimpan lokal, di folder file flag', async () => {
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const tags = [{ tag: 'Contoh Satu' }, { tag: 'penipu' }];
  await lookupFraud('081277770099', async () => ({ stdout: JSON.stringify({ result: { tags } }) }));
  const all = JSON.parse(readFileSync(join(dirname(process.env.GETCONTACT_FLAGS_FILE), 'getcontact-tags.json'), 'utf8'));
  assert.deepEqual(all['081277770099'].tags, tags);
});

test('db: semua tag di-upsert ke getcontact_tags', async () => {
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const db = fakeDb();
  const raw = [{ tag: 'Contoh Dua' }, { tag: 'penipu' }];
  await lookupFraud('081277770098', async () => ({ stdout: JSON.stringify({ result: { tags: raw } }) }), db);
  const call = db.calls.find((c) => c.table === 'getcontact_tags');
  assert.equal(call.row.phone, '081277770098');
  assert.deepEqual(call.row.tags, raw);
});

test('nomor yang tagnya sudah tersimpan tidak di-lookup lagi', async () => {
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  const never = async () => assert.fail('lookup ulang');
  const stored = (data, error = null) => ({ from: () => ({ select: () => ({ eq: () => Promise.resolve({ data, error }) }) }) });
  const r = await lookupFraud('081277770201', never, stored([{ tags: [{ tag: 'penipu' }] }]));
  assert.equal(r.fraudTags, 1);
  assert.equal(await lookupFraud('081277770202', never, stored(null, { message: 'down' })), null);
  assert.equal((await lookupFraud('081277770099', never)).fraudTags, 1); // dari file lokal / cache
});

test('request bersamaan untuk nomor sama hanya satu lookup', async () => {
  process.env.GETCONTACT_DAILY_LIMIT = '50';
  let calls = 0;
  const slow = async () => { calls++; return { stdout: JSON.stringify(tags('penipu')) }; };
  await Promise.all([lookupFraud('081277770301', slow), lookupFraud('+6281277770301', slow)]);
  assert.equal(calls, 1);
});

test('scan mengecek tiap nomor, bukan hanya yang pertama, maks. 3', async () => {
  const asked = [];
  const lookup = async (p) => (asked.push(p), { fraudTags: p === 'b' ? 2 : 0, categories: ['spam'] });
  const found = await lookupNew(['a', 'a', 'b', 'c', 'd', 'e'], [{ phone: 'c' }], null, lookup);
  assert.deepEqual(asked, ['a', 'b', 'd']);
  assert.deepEqual(found, [{ phone: 'b', fraud_tags: 2, categories: ['spam'] }]);
});
