import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, normalizeCompany, matches, boostScore, candidateKeys, isNearNumber, nearMatch, normalizeDomain, extractEntities } from '../lib/entities.js';

test('money amounts after Rp are not bank accounts', () => {
  const banks = extractEntities('harga Rp 228.959.768 per bulan');
  assert.ok(!banks.some((e) => e.type === 'bank_account'));
  assert.ok(!extractEntities('Rp228959768').some((e) => e.type === 'bank_account'));
});

test('dotted thousands are not accounts unless rek or bank comes before', () => {
  assert.ok(!extractEntities('bayar 5.000.000 BCA').some((e) => e.type === 'bank_account'));
  assert.deepEqual(
    extractEntities('transfer BCA 5.000.000').filter((e) => e.type === 'bank_account').map((e) => e.value),
    ['BCA 5000000']
  );
  assert.deepEqual(
    extractEntities('rek 5.000.000').filter((e) => e.type === 'bank_account').map((e) => e.value),
    ['5000000']
  );
});

test('Rp amounts and dotted thousands are not phones, real dotted phones still are', () => {
  assert.ok(!extractEntities('Rp 62.800.000.000').some((e) => e.type === 'phone'));
  assert.ok(!extractEntities('total 62.800.000.000').some((e) => e.type === 'phone'));
  assert.deepEqual(
    extractEntities('hubungi 0812.8456.866').filter((e) => e.type === 'phone').map((e) => e.value),
    ['08128456866']
  );
});

test('digits inside a URL are not bank accounts', () => {
  const found = extractEntities('cek https://x.com/id/228959769 sekarang');
  assert.ok(!found.some((e) => e.type === 'bank_account'));
  assert.ok(found.some((e) => e.type === 'domain' && e.value === 'x.com'));
});

test('bank accounts need a bank name, rek, or a number-only input', () => {
  assert.deepEqual(extractEntities('transfer BNI 228959768').filter((e) => e.type === 'bank_account'), [
    { type: 'bank_account', value: 'BNI 228959768', bank: 'BNI' },
  ]);
  assert.ok(extractEntities('rek 228959768').some((e) => e.type === 'bank_account' && e.value === '228959768'));
  assert.ok(extractEntities('228959768').some((e) => e.type === 'bank_account'));
  assert.ok(!extractEntities('kode 228959768 untuk login').some((e) => e.type === 'bank_account'));
});

test('near number differs only in last 1-3 digits', () => {
  assert.ok(isNearNumber('08128456866', '08128456860'));
  assert.ok(isNearNumber('08128456866', '08128456777'));
  assert.ok(!isNearNumber('08128456866', '08118456866'));
  assert.ok(!isNearNumber('08128456866', '081284568660'));
  assert.ok(!isNearNumber('08128456866', '08128456866'));
});

test('near match only for confirmed entries', () => {
  const entry = (status) => ({ entity_type: 'phone', normalized_value: '08128456866', highest_risk_status: status });
  assert.ok(nearMatch('phone', '08128456869', entry('Verified Scam')));
  assert.ok(!nearMatch('phone', '08128456869', entry('Unverified Scan')));
  assert.ok(!nearMatch('phone', '08128456866', entry('Verified Scam')));
});

test('domain keys strip scheme and www', () => {
  assert.equal(normalizeDomain('https://www.Contoh-Loker.com/daftar'), 'contoh-loker.com');
  assert.deepEqual(candidateKeys('domain', 'www.contoh.co.id'), ['contoh.co.id']);
});

test('phone formats collapse to 08', () => {
  for (const v of ['+62 812-8456-866', '628128456866', '8128456866', '08128456866'])
    assert.equal(normalizePhone(v), '08128456866');
  assert.equal(normalizePhone('12345'), null);
});

test('bank matches on digits, rejects other bank', () => {
  const e = { entity_type: 'bank_account', normalized_value: 'BNI-228959768' };
  assert.ok(matches('bank_account', 'BNI - 228959768 a.n. X', e));
  assert.ok(matches('bank_account', '228959768', e));
  assert.ok(!matches('bank_account', 'BCA 228959768', e));
  assert.deepEqual(candidateKeys('bank_account', 'tidak ada'), []);
});

test('company key matches seed format', () => {
  assert.equal(normalizeCompany('PT. Samudera Logistik Indo'), 'COMP-PT_SAMUDERA_LOGISTIK_INDO');
});

test('unverified hits never raise the score', () => {
  const hit = (s, type = 'phone') => ({ type, entry: { highest_risk_status: s } });
  assert.equal(boostScore(10, [hit('Unverified Scan'), hit('Investigation')]), 10);
  assert.equal(boostScore(10, [hit('Verified Scam')]), 85);
  assert.equal(boostScore(10, [hit('Confirmed Fraud', 'company_name')]), 70);
});

test('foreign numbers and account-holder names do not mismatch', () => {
  assert.equal(normalizePhone('+855 75 727 826'), null);
  assert.ok(matches('bank_account', 'a.n. Dana Putri, BCA 803696088', { entity_type: 'bank_account', normalized_value: 'BCA-803696088' }));
});
