// Impor screenshot untuk pengelola. Hanya jalan di laptop lewat `npm run dev:import`.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { extractEntities, normalizeBank, normalizePhone } from './entities.js';

const run = promisify(execFile);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_TEXT = 10_000;

// Sama dengan CHECK platform_contact / modus_category di supabase/migrations
export const PLATFORMS = ['Instagram DM', 'Threads', 'LinkedIn InMail', 'Telegram', 'SMS', 'WhatsApp', 'Facebook Jobs', 'LINE'];
export const SCAM_TYPES = [
  'Tugas Review E-Commerce / Top Up Saldo Fiktif',
  'Loker Luar Negeri / Kamboja Scam Call Center',
  'Kerja Paruh Waktu Undangan File APK Surat Panggilan',
  'Loker BUMN / Pertamina Tiket Travel Bodong',
  'Freelance Like & Subscribe YouTube / TikTok Deposit',
  'Loker Admin Berkedok Pinjol (Minta KTP & Selfie)',
  'Admin Typing / Ketik Dokumen Berbayar Registrasi',
];

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1'];

/**
 * Satu-satunya penjaga halaman dan API. Header bisa dipalsukan dari LAN,
 * jadi ADMIN_IMPORT hanya di-set oleh script dev:import yang bind ke 127.0.0.1.
 */
export function allowed(headers, { api = false, env = process.env } = {}) {
  if (env.NODE_ENV !== 'development' || env.ADMIN_IMPORT !== '1') return false;
  const host = headers.get('host') || '';
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d{1,5})?$/i.test(host)) return false;
  for (const name of ['x-forwarded-for', 'x-real-ip']) {
    const value = headers.get(name);
    if (value !== null && !value.split(',').every((ip) => LOOPBACK.includes(ip.trim()))) return false;
  }
  const origin = headers.get('origin');
  if (origin !== null) {
    const m = origin.match(/^https?:\/\/([^/]+)$/i);
    if (!m || m[1].toLowerCase() !== host.toLowerCase()) return false;
  }
  const site = headers.get('sec-fetch-site');
  return !api || site === null || site === 'same-origin' || site === 'none';
}

const fail = (status, message) => Object.assign(new Error(message), { status });

export function guessPlatform(filename) {
  const prefix = String(filename || '').match(/^(wa|tg|line|ig)_/i)?.[1].toLowerCase();
  return { wa: 'WhatsApp', tg: 'Telegram', line: 'LINE', ig: 'Instagram DM' }[prefix] || '';
}

/** Cek ukuran dan magic bytes. Ekstensi tidak pernah diambil dari nama file. */
export function imageExt(buf) {
  if (buf.length > MAX_IMAGE_BYTES) throw fail(413, 'Image is larger than 5 MB');
  if (buf.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') return 'png';
  if (buf.subarray(0, 3).toString('hex') === 'ffd8ff') return 'jpg';
  if (buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  throw fail(400, 'Not a PNG, JPEG or WebP image');
}

export const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

/** @returns {Promise<{data: object|null, error: object|null}>} error = tabel belum ada / DB gagal */
export const findImport = (db, sha) =>
  db.from('imported_messages').select('image_sha256').eq('image_sha256', sha).maybeSingle();

const OCR_PY = `
import sys, json
from app import analyze
print(json.dumps(analyze(sys.stdin.buffer.read())["text"]))
`;

/** RapidOCR lokal (cv-service/app.py). Gambar tidak pernah keluar dari laptop. */
export async function ocrImage(buf) {
  const cwd = join(process.cwd(), 'cv-service');
  const job = run(process.env.CV_PYTHON || join(cwd, '.venv', 'bin', 'python'), ['-c', OCR_PY], {
    cwd,
    timeout: 60_000,
    maxBuffer: 4 * 1024 * 1024,
  });
  job.child.stdin.on('error', () => {}); // EPIPE bila python mati duluan; errornya muncul dari job
  job.child.stdin.end(buf);
  try {
    const { stdout } = await job;
    return JSON.parse(stdout.trim().split('\n').pop());
  } catch (err) {
    // stderr bisa panjang; baris terakhir cukup (traceback Python)
    const why = String(err.stderr || err.message).trim().split('\n').pop().slice(0, 200);
    throw fail(500, `OCR failed: ${why}`);
  }
}

export function entitiesFrom(text) {
  const found = extractEntities(text);
  const pick = (type) => [...new Set(found.filter((e) => e.type === type).map((e) => e.value))];
  return { phones: pick('phone'), accounts: pick('bank_account') };
}

function typed(list, name) {
  if (!Array.isArray(list) || list.length > 50) throw fail(400, `${name} must be a list of at most 50 values`);
  return list.map((v) => String(v).trim()).filter(Boolean);
}

/** Validasi dan normalisasi meta dari klien. */
function clean(meta) {
  const label = meta?.label;
  if (label !== 'scam' && label !== 'legit') throw fail(400, 'Label must be scam or legit');
  const platform = String(meta.platform || '');
  if (!PLATFORMS.includes(platform) && (label === 'scam' || platform)) throw fail(400, 'Choose a valid platform');
  const scamType = label === 'scam' ? meta.scamType : null;
  if (label === 'scam' && !SCAM_TYPES.includes(scamType)) throw fail(400, 'Choose a valid scam type');

  const phones = typed(meta.phones, 'phones').map((raw) => {
    const p = /^\+?[\d\s().-]+$/.test(raw) && normalizePhone(raw);
    if (!p) throw fail(400, `Invalid phone number: ${raw.slice(0, 60)}`);
    return p;
  });
  const banks = typed(meta.accounts, 'accounts').map((raw) => {
    const b = normalizeBank(raw);
    // Dua nomor dalam satu baris: normalizeBank diam-diam membuang yang kedua
    if (!b || b.digits !== raw.replace(/\D/g, '')) throw fail(400, `Invalid account number: ${raw.slice(0, 60)}`);
    return b;
  });
  const named = new Set(banks.filter((b) => b.bank).map((b) => b.digits));
  const accounts = banks
    .filter((b) => b.bank || !named.has(b.digits))
    .map((b) => (b.bank ? `${b.bank} - ${b.digits}` : b.digits));

  return {
    label,
    platform,
    scamType,
    phones: [...new Set(phones)],
    accounts: [...new Set(accounts)],
    company: String(meta.company || '').trim().slice(0, 200),
    text: String(meta.text || '').slice(0, MAX_TEXT),
  };
}

/**
 * Simpan satu screenshot yang sudah ditinjau. Urutan: cek duplikat, tulis gambar,
 * fraud_reports (scam saja; trigger DB mengisi blacklist), imported_messages paling akhir.
 */
export async function saveImport(db, image, meta, dir = join(process.cwd(), '.data', 'imports')) {
  const ext = imageExt(image);
  const m = clean(meta);
  const sha = sha256(image);

  const { data, error } = await findImport(db, sha);
  if (error) throw fail(500, `Nothing saved. Cannot read imported_messages: ${error.message}`);
  if (data) return { imported: true, sha256: sha };

  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${sha}.${ext}`), image, { mode: 0o600 });

  const pairs = m.label === 'scam' ? Math.max(m.phones.length, m.accounts.length) : 0;
  if (pairs) {
    const now = new Date().toISOString();
    // PERHATIAN: baris terverifikasi bisa dibaca publik, jangan pernah masukkan isi pesan
    const rows = Array.from({ length: pairs }, (_, i) => ({
      report_code: `IMP-${sha.slice(0, 12)}-${i}`,
      reported_at: now,
      reporter_alias: 'Admin import',
      reporter_city: 'Indonesia',
      platform_contact: m.platform,
      fake_company_name: m.company || 'Perusahaan Terlapor',
      modus_category: m.scamType,
      financial_loss_idr: 0,
      suspect_contact: m.phones[i] || '-',
      suspect_payment_account: m.accounts[i] || '-',
      chronology_snippet: 'Diimpor dari screenshot yang ditinjau pengelola.',
      risk_status: 'High Risk',
      is_email_verified: true,
    }));
    // ponytail: ignoreDuplicates agar retry tidak menghitung ganda. Batasnya: bila insert di bawah gagal
    // lalu nomor diedit sebelum retry, baris dengan indeks yang sama tidak diperbarui.
    const { error: reportError } = await db
      .from('fraud_reports')
      .upsert(rows, { onConflict: 'report_code', ignoreDuplicates: true });
    if (reportError) throw fail(500, `fraud_reports: ${reportError.message}`);
  }

  const { error: insertError } = await db.from('imported_messages').insert({
    image_sha256: sha,
    label: m.label,
    platform: m.platform || null,
    message_text: m.text,
    phones: m.phones,
    accounts: m.accounts,
    company: m.company || null,
    scam_type: m.scamType,
  });
  if (insertError?.code === '23505') return { imported: true, sha256: sha };
  if (insertError) throw fail(500, `imported_messages: ${insertError.message}`);
  return { saved: true, sha256: sha };
}
