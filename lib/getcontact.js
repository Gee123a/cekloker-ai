// Cek tag GetContact lewat getcontact-cli lokal (akun operator). Mati kecuali GETCONTACT_ENABLED=1.
// Privasi: API/DB hanya dapat kata kamus yang cocok + kategori; tag mentah cuma ke tabel service-role.
import { execFile } from 'node:child_process';
import { chmod, mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { createClient } from '@supabase/supabase-js';
import { normalizePhone } from './entities.js';

const run = promisify(execFile);
const CATEGORIES = {
  penipuan: ['penipu', 'penipuan', 'nipu', 'tipu', 'tukang tipu', 'scam', 'scammer', 'fraud', 'phishing', 'bodong', 'loker palsu', 'lowongan palsu', 'apk palsu'],
  judi: ['judol', 'judi online', 'slot gacor'],
  pinjaman: ['pinjol', 'rentenir', 'debt collector'],
  spam: ['spam', 'spammer', 'modus', 'jangan angkat', 'jangan diangkat'],
};
// ponytail: whole-word lookaround, bukan \b, agar aman untuk huruf non-ASCII
const TERMS = Object.entries(CATEGORIES).flatMap(([cat, words]) =>
  words.map((word) => ({ cat, word, re: new RegExp(`(?<![\\p{L}\\p{N}])${word}(?![\\p{L}\\p{N}])`, 'iu') })),
);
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

/** @returns {{fraudTags:number, words:string[], categories:string[]}|null} null = body tidak valid */
export function classifyTags(body) {
  const tags = body?.result?.tags;
  if (!Array.isArray(tags)) return null;
  const words = new Set();
  const categories = new Set();
  let fraudTags = 0;
  for (const t of tags) {
    const text = String(t?.tag || '').replace(/[\s_.-]+/g, ' ');
    let hit = false;
    for (const { cat, word, re } of TERMS) {
      if (!re.test(text)) continue;
      hit = true;
      words.add(word);
      categories.add(cat);
    }
    if (hit) fraudTags++;
  }
  return { fraudTags, words: [...words].sort(), categories: [...categories].sort() };
}

export const getcontactEnabled = () => process.env.GETCONTACT_ENABLED === '1';

const flagsFile = () => process.env.GETCONTACT_FLAGS_FILE || join(process.cwd(), '.data', 'getcontact-flags.json');

// Satu record per nomor (ditimpa). Tidak pernah menyimpan tag mentah. Error tulis hanya dicatat.
let queue = Promise.resolve();
export function saveFlag(phone, sig, file = flagsFile()) {
  return (queue = queue.then(async () => {
    try {
      let rows = [];
      try {
        rows = JSON.parse(await readFile(file, 'utf8'));
      } catch {}
      const rec = { phone, fraudTags: sig.fraudTags, words: sig.words, categories: sig.categories, checkedAt: new Date().toISOString() };
      const i = rows.findIndex((r) => r.phone === phone);
      if (i >= 0) rows[i] = rec;
      else rows.push(rec);
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(rows, null, 2), { mode: 0o600 });
      await chmod(file, 0o600);
    } catch {
      console.warn('GetContact simpan flag gagal');
    }
  }));
}

// Semua tag mentah (bisa memuat nama orang): tabel khusus service-role, tidak pernah ke API/browser/git.
export async function persistTags(phone, tags, db) {
  try {
    const { error } = await db.from('getcontact_tags').upsert({ phone, tags, checked_at: new Date().toISOString() }, { onConflict: 'phone' });
    if (error) throw new Error('upsert');
  } catch {
    console.warn('GetContact simpan tag ke DB gagal, pakai file lokal');
    await saveTags(phone, tags);
  }
}

const tagsFile = () => join(dirname(flagsFile()), 'getcontact-tags.json');

// Tag yang sudah pernah diambil (DB, lalu file lokal). Throw jika DB tak terbaca dan file tak punya:
// lebih baik "tidak bisa dicek" daripada lookup ulang nomor yang sama.
async function savedTags(phone, db) {
  let dbDown = false;
  if (db) {
    try {
      const { data, error } = await db.from('getcontact_tags').select('tags').eq('phone', phone);
      if (error) throw new Error('select');
      if (data?.[0]) return data[0].tags;
    } catch {
      dbDown = true;
    }
  }
  try {
    const hit = JSON.parse(await readFile(tagsFile(), 'utf8'))[phone];
    if (hit) return hit.tags;
  } catch {}
  if (dbDown) throw new Error('db');
  return null;
}

// Fallback tanpa DB.
export function saveTags(phone, tags, file = tagsFile()) {
  return (queue = queue.then(async () => {
    try {
      let all = {};
      try {
        all = JSON.parse(await readFile(file, 'utf8'));
      } catch {}
      all[phone] = { tags, checkedAt: new Date().toISOString() };
      await mkdir(dirname(file), { recursive: true });
      await writeFile(file, JSON.stringify(all, null, 2), { mode: 0o600 });
      await chmod(file, 0o600);
    } catch {
      console.warn('GetContact simpan tag gagal');
    }
  }));
}

// Klien service-role hanya untuk tulis flag. Tanpa kunci = null (pakai file lokal saja).
let serviceDb;
export function flagDb() {
  if (serviceDb !== undefined) return serviceDb;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  try {
    serviceDb = url && key ? createClient(url, key, { auth: { persistSession: false }, db: { retry: false, timeout: 4000 } }) : null;
  } catch {
    serviceDb = null;
  }
  return serviceDb;
}

// Tidak pernah throw. Gagal DB -> fallback ke file lokal. Nomor tidak pernah masuk log.
export async function persistFlag(phone, sig, db, file) {
  try {
    const { error } = await db.from('getcontact_flags').upsert(
      { phone, fraud_tags: sig.fraudTags, words: sig.words, categories: sig.categories, checked_at: new Date().toISOString() },
      { onConflict: 'phone' },
    );
    if (error) throw new Error('upsert');
  } catch {
    console.warn('GetContact simpan flag ke DB gagal, pakai file lokal');
    await saveFlag(phone, sig, file);
  }
}

// Baca flag tersimpan saja, tanpa panggilan GetContact. Tidak pernah throw: tanpa db/tabel = [].
export async function readFlags(db, phones) {
  try {
    const keys = [...new Set((phones || []).map(normalizePhone).filter(Boolean))];
    if (!db || !keys.length) return [];
    const { data, error } = await db.from('getcontact_flags').select('phone, fraud_tags, categories').in('phone', keys);
    return !error && Array.isArray(data) ? data : [];
  } catch {
    return [];
  }
}

// Cek tiap nomor yang belum punya flag, maks. `max` per scan demi kuota akun.
// Nomor yang tagnya sudah tersimpan tidak memakai kuota (lihat lookupOnce).
export async function lookupNew(phones, known, db, lookup = lookupFraud, max = 3) {
  const todo = [...new Set(phones)].filter((p) => !known.some((f) => f.phone === p)).slice(0, max);
  const found = [];
  for (const phone of todo) {
    const r = await lookup(phone, undefined, db);
    if (r?.fraudTags > 0) found.push({ phone, fraud_tags: r.fraudTags, categories: r.categories });
  }
  return found;
}

// Request bersamaan untuk nomor yang sama berbagi satu lookup
const pending = new Map();

/** @returns {Promise<{fraudTags:number, words:string[], categories:string[]}|null>} null = tidak bisa dicek */
export function lookupFraud(raw, exec = run, db = null) {
  const phone = normalizePhone(raw);
  if (!getcontactEnabled() || !phone) return Promise.resolve(null);
  if (!pending.has(phone)) pending.set(phone, lookupOnce(phone, exec, db).finally(() => pending.delete(phone)));
  return pending.get(phone);
}

async function lookupOnce(phone, exec, db) {
  const hit = cache.get(phone);
  if (hit && Date.now() - hit.at < 86_400_000) return hit.value;

  // Nomor yang tagnya sudah tersimpan tidak pernah di-lookup lagi (tanpa kuota, tanpa kedaluwarsa)
  try {
    const tags = await savedTags(phone, db);
    const sig = tags && classifyTags({ result: { tags } });
    if (sig) {
      cache.set(phone, { at: Date.now(), value: sig });
      return sig;
    }
  } catch {
    console.warn('GetContact cek tag tersimpan gagal, lookup dilewati');
    return null;
  }

  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) [day, used] = [today, 0];
  if (used >= Number(process.env.GETCONTACT_DAILY_LIMIT || 20)) return null;
  used++;

  try {
    const dir = process.env.GETCONTACT_DIR || join(homedir(), 'getcontact-cli');
    const { stdout } = await exec(process.env.GETCONTACT_PYTHON || 'python3', ['-c', PY, dir, phone], { timeout: 15_000 });
    const body = JSON.parse(stdout);
    const sig = classifyTags(body);
    if (sig === null) return null;
    if (db) void persistTags(phone, body.result.tags, db);
    else await saveTags(phone, body.result.tags);
    if (cache.size > 1000) cache.clear();
    cache.set(phone, { at: Date.now(), value: sig });
    // Tulis DB tidak ditunggu: lookup tetap cepat walau DB lambat
    if (sig.fraudTags > 0) {
      if (db) void persistFlag(phone, sig, db);
      else await saveFlag(phone, sig);
    }
    return sig;
  } catch {
    // jangan log error mentah: bisa memuat nomor atau isi respons
    console.warn('GetContact lookup gagal');
    return null;
  }
}
