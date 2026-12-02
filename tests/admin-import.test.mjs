import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PLATFORMS, SCAM_TYPES, allowed, entitiesFrom, guessPlatform, imageExt, saveImport } from '../lib/admin-import.js';
import { candidateKeys } from '../lib/entities.js';

const root = mkdtempSync(join(tmpdir(), 'admin-import-test-'));
test.after(() => rmSync(root, { recursive: true, force: true }));

const png = Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.from('fake image')]);

function fakeDb({ existing = null, selectError = null, insertError = null } = {}) {
  const calls = [];
  const from = (table) => ({
    select: () => {
      calls.push({ table, op: 'select' });
      return { eq: () => ({ maybeSingle: async () => ({ data: existing, error: selectError }) }) };
    },
    upsert: async (rows, options) => (calls.push({ table, op: 'upsert', rows, options }), { error: null }),
    insert: async (row) => (calls.push({ table, op: 'insert', row }), { error: insertError }),
    update: () => assert.fail(`update ${table}`),
    delete: () => assert.fail(`delete ${table}`),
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

const env = { NODE_ENV: 'development', ADMIN_IMPORT: '1' };
const guard = (headers, options = {}) => allowed(new Headers({ host: 'localhost:3000', ...headers }), { env, api: true, ...options });

test('guard allows loopback only', () => {
  for (const host of ['localhost', 'localhost:3000', '127.0.0.1:3001', '[::1]:3000']) assert.ok(guard({ host }), host);
  assert.ok(guard({ 'x-forwarded-for': '::ffff:127.0.0.1, ::1', 'x-real-ip': '127.0.0.1' }));
  assert.ok(guard({ origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' }));
  assert.ok(guard({ 'sec-fetch-site': 'none' }));
});

test('guard refuses production, missing flag, LAN and foreign origins', () => {
  assert.ok(!guard({}, { env: { ...env, NODE_ENV: 'production' } }));
  assert.ok(!guard({}, { env: { NODE_ENV: 'development' } }));
  for (const headers of [
    { host: '192.168.1.5:3000' },
    { host: 'localhost.evil.test' },
    { host: '' },
    { 'x-forwarded-for': '192.168.1.9' },
    { 'x-forwarded-for': '127.0.0.1, 10.0.0.2' },
    { 'x-real-ip': '10.0.0.2' },
    { origin: 'https://evil.test' },
    { origin: 'http://localhost:4000' },
    { origin: 'null' },
    { 'sec-fetch-site': 'cross-site' },
    { 'sec-fetch-site': 'same-site' },
  ]) {
    assert.ok(!guard(headers), JSON.stringify(headers));
  }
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
    'fraud_reports.upsert',
    'imported_messages.insert',
  ]);
  const { rows, options } = db.calls[1];
  assert.deepEqual(options, { onConflict: 'report_code', ignoreDuplicates: true });
  assert.deepEqual(
    rows.map((r) => [r.report_code, r.suspect_contact, r.suspect_payment_account]),
    [
      [`IMP-${sha256.slice(0, 12)}-0`, '081200000000', 'BCA - 1234567890'],
      [`IMP-${sha256.slice(0, 12)}-1`, '081200000001', '0000111122'],
      [`IMP-${sha256.slice(0, 12)}-2`, '081200000002', '-'],
    ]
  );
  assert.ok(!JSON.stringify(rows).includes('RAHASIA'));
  assert.ok(rows.every((r) => r.is_email_verified === true && r.risk_status === 'High Risk' && r.platform_contact === 'LINE'));
  assert.equal(db.calls[2].row.message_text, scam.text);

  // Kunci yang dibuat trigger harus bisa ditemukan oleh pencarian
  assert.ok(candidateKeys('phone', scam.phones[0]).includes(rows[0].suspect_contact.replace(/[^0-9+]/g, '')));
  assert.ok(candidateKeys('bank_account', scam.accounts[0]).includes(rows[0].suspect_payment_account.replace(/\s+/g, '').toUpperCase()));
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

test('db errors surface', async () => {
  const db = fakeDb({ insertError: { message: 'boom' } });
  await assert.rejects(saveImport(db, png, scam, join(root, 'err')), /boom/);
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
