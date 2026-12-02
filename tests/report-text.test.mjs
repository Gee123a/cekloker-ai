import test from 'node:test';
import assert from 'node:assert/strict';
import { buildReport } from '../lib/report-text.js';

test('transfer report includes account and bank lines', () => {
  const out = buildReport({ kasus: 'transfer', suspect: '0821', bank: 'BCA', account: '123', amount: 'Rp 500.000', date: '1 Des', chronology: 'Dihubungi via WA' });
  assert.match(out, /Jenis kejadian: Sudah transfer/);
  assert.match(out, /Bank\/e-wallet saya: BCA/);
  assert.match(out, /Rekening tujuan: 123/);
  assert.match(out, /Jumlah: Rp 500\.000/);
});

test('data report omits transfer-only lines', () => {
  const out = buildReport({ kasus: 'data', suspect: '0821' });
  assert.match(out, /Sudah kirim KTP\/data/);
  assert.doesNotMatch(out, /Rekening tujuan/);
  assert.doesNotMatch(out, /Jumlah/);
});

test('empty fields show as [isi]', () => {
  const out = buildReport({ kasus: 'transfer', suspect: '  ' });
  assert.match(out, /Nomor pelaku: \[isi\]/);
  assert.match(out, /Rekening tujuan: \[isi\]/);
  assert.match(out, /Kronologi:\n\[isi\]$/);
});
