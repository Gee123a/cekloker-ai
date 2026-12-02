import test from 'node:test';
import assert from 'node:assert/strict';
import { aggregateTrail } from '../lib/trail.js';

const base = { is_email_verified: true, fake_company_name: 'PT Contoh Jaya', financial_loss_idr: 1000000 };

test('aggregates only verified reports naming the company, case-insensitively', () => {
  const reports = [
    { ...base, suspect_contact: '0812', suspect_payment_account: 'BRI - 1', reporter_city: 'Medan', platform_contact: 'SMS', modus_category: 'Tugas Review', reported_at: '2024-09-13 00:00:00+07' },
    { ...base, fake_company_name: 'pt contoh jaya', suspect_contact: '0812', suspect_payment_account: '-', reporter_city: 'Medan', platform_contact: 'Telegram', modus_category: 'Tugas Review', reported_at: '2024-10-01T00:00:00+00:00', financial_loss_idr: 2000000 },
    { ...base, is_email_verified: false, suspect_contact: '0899' },
    { ...base, fake_company_name: 'PT Contoh Jaya Makmur', suspect_contact: '0877' },
    { ...base, fake_company_name: 'PT Contoh', suspect_contact: '0855' },
  ];
  const t = aggregateTrail('PT Contoh Jaya', reports);
  assert.equal(t.count, 2);
  assert.equal(t.totalLoss, 3000000);
  assert.deepEqual(t.phones, ['0812']);
  assert.deepEqual(t.accounts, ['BRI - 1']);
  assert.deepEqual(t.cities, [['Medan', 2]]);
  assert.deepEqual(t.platforms, [['SMS', 1], ['Telegram', 1]]);
  assert.deepEqual(t.modus, [['Tugas Review', 2]]);
  assert.equal(t.firstAt, '2024-09-13 00:00:00+07');
  assert.equal(t.lastAt, '2024-10-01T00:00:00+00:00');
});

test('no LIKE semantics: wildcards in the name do not match', () => {
  const reports = [{ ...base, fake_company_name: 'PT Contoh Jaya' }];
  assert.equal(aggregateTrail('PT %', reports).count, 0);
  assert.equal(aggregateTrail('PT _ontoh Jaya', reports).count, 0);
});

test('unknown or empty company returns zero counts and no values', () => {
  const t = aggregateTrail('Tidak Ada', [{ ...base }]);
  assert.equal(t.count, 0);
  assert.equal(t.totalLoss, 0);
  assert.deepEqual(t.phones, []);
  assert.equal(t.firstAt, null);
  assert.equal(aggregateTrail('  ', [{ ...base, fake_company_name: '' }]).count, 0);
});

test('drops placeholder dash and empty values', () => {
  const t = aggregateTrail('PT Contoh Jaya', [
    { ...base, suspect_contact: '-', suspect_payment_account: '', reporter_city: '-', platform_contact: null, modus_category: '-' },
  ]);
  assert.deepEqual(t.phones, []);
  assert.deepEqual(t.accounts, []);
  assert.deepEqual(t.cities, []);
  assert.deepEqual(t.platforms, []);
  assert.deepEqual(t.modus, []);
});
