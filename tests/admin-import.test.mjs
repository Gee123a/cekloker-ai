import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLATFORMS, SCAM_TYPES, authorize, entitiesFrom, guessPlatform, imageExt, saveImport } from '../lib/admin-import.js';
import { candidateKeys } from '../lib/entities.js';

const root = mkdtempSync(join(tmpdir(), 'admin-import-test-'));
test.after(() => rmSync(root, { recursive: true, force: true }));

const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('fake image')]);

function fakeDb({ existing = null, selectError = null, insertError = null, upsertError = null, upsertStatus = 400, deleteError = null } = {}) {
  const calls = [];
  const from = (table) => ({
    select: () => {
      calls.push({ table, op: 'select' });
      return { eq: () => ({ maybeSingle: async () => ({ data: existing, error: selectError }) }) };
    },
    upsert: async (rows, options) => (calls.push({ table, op: 'upsert', rows, options }), { error: upsertError, status: upsertError ? upsertStatus : 201 }),
    insert: async (row) => (calls.push({ table, op: 'insert', row }), { error: insertError }),
    update: () => assert.fail(`update ${table}`),
    delete: () => ({
      eq: async (column, value) => (calls.push({ table, op: 'delete', column, value }), { error: deleteError }),
    }),
  });
  return { calls, from };
}

const scam = {
  label: 'scam',
  platform: 'LINE',
  scamType: SCAM_TYPES[0],
  company: 'PT Contoh Palsu',
  text: 'RAHASIA-ISI-PESAN transfer ke BCA 1234567890',
  phones: ['+62 812-0000-0000', '081200000000', '081200000001', '081200000002'],
  accounts: ['BCA 1234567890', '1234567890', '0000111122'],
};

const users = {
  admin: { app_metadata: { role: 'admin' } },
  user: { app_metadata: { role: 'user' } },
  selfmade: { app_metadata: {}, user_metadata: { role: 'admin' } },
};
const authDb = {
  auth: {
    getUser: async (token) =>
      users[token] ? { data: { user: users[token] }, error: null } : { data: { user: null }, error: { message: 'bad jwt' } },
  },
  from: () => assert.fail('profiles or any table must not be read for auth'),
};
const serviceEnv = { SUPABASE_SERVICE_ROLE_KEY: 'fake-service-key' };
const request = (authorization, ip = '192.0.2.1') =>
  new Request('http://app.test/api/admin/import', {
    method: 'POST',
    headers: { 'x-real-ip': ip, ...(authorization && { authorization }) },
  });

test('auth: admin passes, everything else is refused', async () => {
  await authorize(request('Bearer admin'), authDb, serviceEnv);
  for (const [header, status] of [
    [undefined, 401],
    ['Basic admin', 401],
    ['Bearer ', 401],
    ['Bearer forged', 401],
    ['Bearer user', 403],
    ['Bearer selfmade', 403],
  ]) {
    await assert.rejects(authorize(request(header), authDb, serviceEnv), { status }, String(header));
  }
});

test('auth: missing service key or client is 503', async () => {
  await assert.rejects(authorize(request('Bearer admin'), authDb, {}), { status: 503 });
  await assert.rejects(authorize(request('Bearer admin'), null, serviceEnv), { status: 503 });
});

test('auth: rate limited after 600 requests a minute', async () => {
  for (let i = 0; i < 600; i++) await authorize(request('Bearer admin', '192.0.2.2'), authDb, serviceEnv);
  await assert.rejects(authorize(request('Bearer admin', '192.0.2.2'), authDb, serviceEnv), { status: 429 });
});

test('platform guess, image check and extraction', () => {
  assert.equal(guessPlatform('WA_1.png'), 'WhatsApp');
  assert.equal(guessPlatform('tg_1.png'), 'Telegram');
  assert.equal(guessPlatform('Line_1.png'), 'LINE');
  assert.equal(guessPlatform('ig_1.png'), 'Instagram DM');
  assert.equal(guessPlatform('screenshot_wa_.png'), '');
  assert.equal(imageExt(png), 'png');
  assert.throws(() => imageExt(Buffer.from('GIF89a')), { status: 400 });
  assert.throws(() => imageExt(Buffer.alloc(5 * 1024 * 1024 + 1)), { status: 413 });
  assert.deepEqual(entitiesFrom('081200000000 BCA 1234567890 081200000000'), {
    phones: ['081200000000'],
    accounts: ['BCA 1234567890'],
  });
});

test('legit save never touches fraud_reports or blacklist_entities', async () => {
  const db = fakeDb();
  const dir = join(root, 'legit');
  const result = await saveImport(db, png, { ...scam, label: 'legit', platform: '' }, dir);
  assert.ok(result.saved);
  assert.deepEqual(db.calls.map((c) => `${c.table}.${c.op}`), ['imported_messages.select', 'imported_messages.insert']);
  assert.equal(db.calls[1].row.scam_type, null);
  assert.deepEqual(readdirSync(dir), [`${result.sha256}.png`]);
});

test('scam save pairs numbers and accounts without message text', async () => {
  const db = fakeDb();
  const { sha256 } = await saveImport(db, png, scam, join(root, 'scam'));
  assert.deepEqual(db.calls.map((c) => `${c.table}.${c.op}`), [
    'imported_messages.select',
    'imported_messages.insert',
    'fraud_reports.upsert',
  ]);
  const { rows, options } = db.calls[2];
  const code = (phone, account) =>
    `IMP-${sha256.slice(0, 12)}-${createHash('sha256').update(`${phone}|${account}`).digest('hex').slice(0, 8)}`;
  assert.deepEqual(options, { onConflict: 'report_code' });
  assert.deepEqual(
    rows.map((r) => [r.report_code, r.suspect_contact, r.suspect_payment_account]),
    [
      [code('081200000000', 'BCA - 1234567890'), '081200000000', 'BCA - 1234567890'],
      [code('081200000001', '0000111122'), '081200000001', '0000111122'],
      [code('081200000002', '-'), '081200000002', '-'],
    ]
  );
  assert.ok(!JSON.stringify(rows).includes('RAHASIA'));
  assert.ok(rows.every((r) => r.is_email_verified === true && r.risk_status === 'High Risk' && r.platform_contact === 'LINE'));
  assert.equal(db.calls[1].row.message_text, scam.text);

  // Kunci yang dibuat trigger harus bisa ditemukan oleh pencarian
  assert.ok(candidateKeys('phone', scam.phones[0]).includes(rows[0].suspect_contact.replace(/[^0-9+]/g, '')));
  assert.ok(candidateKeys('bank_account', scam.accounts[0]).includes(rows[0].suspect_payment_account.replace(/\s+/g, '').toUpperCase()));
});

test('retry reuses report codes, corrected values get a new one', async () => {
  const codes = async (change) => {
    const db = fakeDb();
    await saveImport(db, png, { ...scam, ...change }, join(root, 'retry'));
    return db.calls[2].rows.map((r) => r.report_code);
  };
  const first = await codes({});
  assert.deepEqual(await codes({}), first);
  const fixed = await codes({ phones: ['081200000009', '081200000001', '081200000002'] });
  assert.notEqual(fixed[0], first[0]);
  assert.deepEqual(fixed.slice(1), first.slice(1));
});

test('scam without numbers writes no fraud_reports row', async () => {
  const db = fakeDb();
  await saveImport(db, png, { ...scam, phones: [], accounts: [] }, join(root, 'empty'));
  assert.ok(!db.calls.some((c) => c.table === 'fraud_reports'));
});

test('already imported or missing table writes nothing', async () => {
  const dir = join(root, 'none');
  const done = fakeDb({ existing: { image_sha256: 'x' } });
  assert.ok((await saveImport(done, png, scam, dir)).imported);
  assert.equal(done.calls.length, 1);

  const missing = fakeDb({ selectError: { message: 'relation does not exist' } });
  await assert.rejects(saveImport(missing, png, scam, dir), /Nothing saved/);
  assert.equal(missing.calls.length, 1);
  assert.ok(!existsSync(dir));
});

const ops = (db) => db.calls.map((c) => `${c.table}.${c.op}`);

test('message insert failure writes no fraud_reports', async () => {
  const db = fakeDb({ insertError: { message: 'boom' } });
  await assert.rejects(saveImport(db, png, scam, join(root, 'err')), /boom/);
  assert.deepEqual(ops(db), ['imported_messages.select', 'imported_messages.insert']);

  const race = fakeDb({ insertError: { code: '23505', message: 'duplicate' } });
  assert.ok((await saveImport(race, png, scam, join(root, 'err'))).imported);
  assert.ok(!ops(race).includes('fraud_reports.upsert'));
});

test('report failure removes the message row', async () => {
  const db = fakeDb({ upsertError: { message: 'boom' } });
  await assert.rejects(saveImport(db, png, scam, join(root, 'undo')), { message: 'fraud_reports: boom' });
  assert.deepEqual(ops(db), [
    'imported_messages.select',
    'imported_messages.insert',
    'fraud_reports.upsert',
    'imported_messages.delete',
  ]);
  assert.equal(db.calls[3].column, 'image_sha256');
  assert.equal(db.calls[3].value, db.calls[1].row.image_sha256);

  const stuck = fakeDb({ upsertError: { message: 'boom' }, deleteError: { message: 'offline' } });
  await assert.rejects(saveImport(stuck, png, scam, join(root, 'undo')), /boom.*could not be removed \(offline\)/);
});

test('lost upsert response keeps the message row so it cannot be relabelled', async () => {
  const db = fakeDb({ upsertError: { message: 'fetch failed' }, upsertStatus: 0 });
  await assert.rejects(saveImport(db, png, scam, join(root, 'lost')), /may or may not be saved/);
  assert.ok(!ops(db).includes('imported_messages.delete'));
});

test('migration guard looks for text that only the sync fix has', () => {
  const sql = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
  const needles = [...sql('20261202000003_imported_messages.sql').matchAll(/\$s\$(.*?)\$s\$/g)].map((m) => m[1]);
  assert.equal(needles.length, 2);
  for (const needle of needles) {
    assert.ok(sql('20261202000001_blacklist_sync_fix.sql').includes(needle), needle);
    assert.ok(!sql('20261106000001_init_cekloker_schema.sql').includes(needle), needle);
  }
});

test('bad input is rejected before any db call', async () => {
  const db = fakeDb();
  for (const [change, message] of [
    [{ label: 'skip' }, /Label/],
    [{ platform: '' }, /platform/],
    [{ scamType: 'Other' }, /scam type/],
    [{ phones: ['12345'] }, /12345/],
    [{ phones: ['call 081200000000'] }, /call/],
    [{ accounts: ['BCA 123'] }, /BCA 123/],
    [{ accounts: ['1234567890 / 0000111122'] }, /Invalid account/],
  ]) {
    await assert.rejects(saveImport(db, png, { ...scam, ...change }, join(root, 'bad')), message);
  }
  assert.equal(db.calls.length, 0);
});

test('lists match the SQL checks', () => {
  const sql = (name) => readFileSync(new URL(`../supabase/migrations/${name}`, import.meta.url), 'utf8');
  for (const p of PLATFORMS) assert.ok(sql('20261202000003_imported_messages.sql').includes(`'${p}'`), p);
  for (const s of SCAM_TYPES) assert.ok(sql('20261106000001_init_cekloker_schema.sql').includes(`'${s}'`), s);
});
