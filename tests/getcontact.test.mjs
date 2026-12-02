import test from 'node:test';
import assert from 'node:assert/strict';
import { countFraudTags, lookupFraud } from '../lib/getcontact.js';

const body = { result: { tags: [{ tag: 'PENIPU loker' }, { tag: 'Budi_Scammer' }, { tag: 'Budi Kantor' }] } };
const fake = async () => ({ stdout: JSON.stringify(body) });

test('hanya hitung tag penipuan', () => {
  assert.equal(countFraudTags(body), 2);
  assert.equal(countFraudTags({}), null);
});

test('mati secara default; tidak membocorkan tag; kuota harian', async () => {
  delete process.env.GETCONTACT_ENABLED;
  assert.equal(await lookupFraud('081234567890', fake), null);
  process.env.GETCONTACT_ENABLED = '1';
  process.env.GETCONTACT_DAILY_LIMIT = '1';
  assert.deepEqual(await lookupFraud('081234567890', fake), { fraudTags: 2 });
  assert.deepEqual(await lookupFraud('+6281234567890', fake), { fraudTags: 2 }); // cache
  assert.equal(await lookupFraud('081299999999', fake), null); // kuota habis
});
