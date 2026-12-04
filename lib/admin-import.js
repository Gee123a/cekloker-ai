// Impor screenshot untuk pengelola (/admin/import). API hanya untuk user Supabase dengan role admin.
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { extractEntities, normalizeBank, normalizePhone } from './entities.js';
import { limited } from './rate-limit.js';

const run = promisify(execFile);

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// gambar + meta + overhead multipart
export const MAX_BODY_BYTES = MAX_IMAGE_BYTES + 1024 * 1024;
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

const fail = (status, message) => Object.assign(new Error(message), { status });

/**
 * Satu-satunya penjaga API. Panggil SEBELUM membaca body. Melempar error ber-status.
 * Role hanya dari app_metadata: user_metadata dan profiles bisa diubah pemilik akun.
 */
export async function authorize(request, db, env = process.env) {
  if (limited(request, 'admin-import', 600, 60_000)) throw fail(429, 'Too many requests. Try again in a minute.');
  if (!env.SUPABASE_SERVICE_ROLE_KEY || !db) {
    throw fail(503, 'Import needs Supabase with SUPABASE_SERVICE_ROLE_KEY on the server.');
  }
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) throw fail(401, 'Sign in required');
  const { data, error } = await db.auth.getUser(token);
  if (error || !data?.user) throw fail(401, 'Session is invalid or expired. Sign in again.');
  if (data.user.app_metadata?.role !== 'admin') throw fail(403, 'This account is not an admin.');
}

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

async function runOcr(buf) {
  // turbopackIgnore: tracing saat `next build` tidak boleh mengikuti symlink di cv-service/.venv
  const cwd = join(/* turbopackIgnore: true */ process.cwd(), 'cv-service');
  // Path relatif di-resolve terhadap cwd
  const job = run(process.env.CV_PYTHON || '.venv/bin/python', ['-c', OCR_PY], {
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
    // Hanya stderr: stdout / pesan JSON.parse bisa memuat teks OCR
    console.error('OCR failed:', err.code || err.signal || err.name, String(err.stderr || '').slice(-2000));
    throw fail(500, 'OCR failed. Check the server log.');
  }
}

// ponytail: satu proses OCR sekaligus, antrean di memori (PM2 1 instance)
let ocrQueue = Promise.resolve();

/** RapidOCR lokal (cv-service/app.py). Gambar tidak pernah keluar dari server. */
export function ocrImage(buf) {
  const result = ocrQueue.then(() => runOcr(buf));
  ocrQueue = result.catch(() => {});
  return result;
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
 * Simpan satu screenshot yang sudah ditinjau. Urutan: cek duplikat, tulis gambar, imported_messages,
 * lalu fraud_reports (scam saja; trigger DB mengisi blacklist). Nomor tidak pernah masuk blacklist
 * tanpa baris imported_messages, jadi simpan yang gagal tidak bisa diberi label ulang setelahnya.
 */
export async function saveImport(db, image, meta, dir = join(/* turbopackIgnore: true */ process.cwd(), '.data', 'imports')) {
  const ext = imageExt(image);
  const m = clean(meta);
  const sha = sha256(image);

  const { data, error } = await findImport(db, sha);
  if (error) throw fail(500, `Nothing saved. Cannot read imported_messages: ${error.message}`);
  if (data) return { imported: true, sha256: sha };

  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, `${sha}.${ext}`), image, { mode: 0o600 });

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

  const pairs = m.label === 'scam' ? Math.max(m.phones.length, m.accounts.length) : 0;
  if (pairs) {
    const now = new Date().toISOString();
    // PERHATIAN: baris terverifikasi bisa dibaca publik, jangan pernah masukkan isi pesan
    const rows = Array.from({ length: pairs }, (_, i) => ({
      report_code: `IMP-${sha.slice(0, 12)}-${sha256(`${m.phones[i] || '-'}|${m.accounts[i] || '-'}`).slice(0, 8)}`,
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
    // ponytail: kode dari isi baris, jadi retry dengan nilai sama tidak menghitung ganda (trigger hanya jalan
    // saat false -> true). Tanpa ignoreDuplicates: baris publik palsu berkode sama harus ditimpa, bukan dilewati.
    const { error: reportError, status } = await db.from('fraud_reports').upsert(rows, { onConflict: 'report_code' });
    if (reportError) {
      // Batalkan hanya bila database jelas menolak (4xx). Respons hilang/timeout = mungkin sudah tersimpan,
      // jadi baris pesan dipertahankan supaya tidak bisa dilabeli ulang 'legit'.
      if (!(status >= 400 && status < 500)) {
        throw fail(500, `fraud_reports: ${reportError.message}. It may or may not be saved; check report_code IMP-${sha.slice(0, 12)} by hand.`);
      }
      // ponytail: dua langkah tanpa transaksi. Proses mati di antaranya = baris pesan tanpa laporan (hapus manual).
      const { error: undoError } = await db.from('imported_messages').delete().eq('image_sha256', sha);
      const stuck = undoError
        ? `. The imported_messages row ${sha} could not be removed (${undoError.message}); delete it by hand before retrying.`
        : '';
      throw fail(500, `fraud_reports: ${reportError.message}${stuck}`);
    }
  }

  return { saved: true, sha256: sha };
}
