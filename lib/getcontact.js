// Cek tag GetContact lewat getcontact-cli lokal (akun operator). Mati kecuali GETCONTACT_ENABLED=1.
// Privasi: nama/tag tidak pernah keluar dari modul ini, hanya jumlah tag berindikasi penipuan.
import { execFile } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { normalizePhone } from './entities.js';

const run = promisify(execFile);
const FRAUD = /\b(pe?nipu(an)?|tipu|scam(mer)?|fraud|spam(mer)?|modus|jangan (di)?angkat|loker palsu)\b/i;
// Impor fungsinya langsung: CLI-nya menulis nama & tag ke folder results/, ini tidak.
const PY = `
import sys, json
sys.path.insert(0, sys.argv[1])
import gtc
_, cred = gtc.get_cred(gtc.load_store(), None)
print(json.dumps(gtc.api_search(cred, gtc.normalize_phone(sys.argv[2]), "tags")))
`;

// ponytail: cache & kuota harian di memori (1 instance PM2), reset saat restart
const cache = new Map();
let day = '';
let used = 0;

export function countFraudTags(body) {
  const tags = body?.result?.tags;
  if (!Array.isArray(tags)) return null;
  return tags.filter((t) => FRAUD.test(String(t?.tag || '').replace(/[_.-]+/g, ' '))).length;
}

export const getcontactEnabled = () => process.env.GETCONTACT_ENABLED === '1';

/** @returns {Promise<{fraudTags:number}|null>} null = tidak bisa dicek */
export async function lookupFraud(raw, exec = run) {
  const phone = normalizePhone(raw);
  if (!getcontactEnabled() || !phone) return null;
  const hit = cache.get(phone);
  if (hit && Date.now() - hit.at < 86_400_000) return hit.value;

  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) [day, used] = [today, 0];
  if (used >= Number(process.env.GETCONTACT_DAILY_LIMIT || 20)) return null;
  used++;

  try {
    const dir = process.env.GETCONTACT_DIR || join(homedir(), 'getcontact-cli');
    const { stdout } = await exec(process.env.GETCONTACT_PYTHON || 'python3', ['-c', PY, dir, phone], { timeout: 15_000 });
    const fraudTags = countFraudTags(JSON.parse(stdout));
    if (fraudTags === null) return null;
    const value = { fraudTags };
    if (cache.size > 1000) cache.clear();
    cache.set(phone, { at: Date.now(), value });
    return value;
  } catch {
    // jangan log error mentah: bisa memuat nomor atau isi respons
    console.warn('GetContact lookup gagal');
    return null;
  }
}
