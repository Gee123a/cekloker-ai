import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRules } from '../lib/rules.js';
import { limited } from '../lib/rate-limit.js';

test('rules raise on scam signals', () => {
  assert.equal(applyRules('Buka Surat_Panggilan.pdf.apk').floor, 85);
  assert.equal(applyRules('Peserta wajib transfer biaya tiket travel').floor, 75);
  assert.equal(applyRules('Rekrutmen Pertamina kirim ke hrd.pertamina@gmail.com').floor, 75);
});

test('rules ignore disclaimers and ordinary UMKM flyers', () => {
  assert.equal(applyRules('Tidak ada biaya tiket atau travel yang harus dibayar.').floor, 0);
  assert.equal(applyRules('Kafe Senja cari barista. CV ke kafesenja@gmail.com').floor, 0);
});

test('rate limit blocks after max and recovers', () => {
  const req = { headers: new Headers({ 'x-real-ip': '1.2.3.4' }) };
  assert.equal(limited(req, 't', 2, 1000, 0), false);
  assert.equal(limited(req, 't', 2, 1000, 1), false);
  assert.equal(limited(req, 't', 2, 1000, 2), true);
  assert.equal(limited(req, 't', 2, 1000, 2000), false);
});
