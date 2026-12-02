// Normalisasi & pencocokan entitas. Format kunci mengikuti supabase/seed.sql:
// phone '08xxx', bank_account 'BNI-123', company_name 'COMP-PT_NAMA'.
const BANKS = /\b(BCA|BRI|BNI|MANDIRI|BSI|CIMB|PERMATA|DANAMON|BTN|DANA|OVO|GOPAY|SHOPEEPAY|SEABANK|JAGO)\b/i;

export function normalizePhone(raw) {
  const s = String(raw || '').trim();
  let d = s.replace(/\D/g, '');
  if (s.startsWith('+') && !d.startsWith('62')) return null; // nomor luar negeri
  if (d.startsWith('62')) d = '0' + d.slice(2);
  else if (d.startsWith('8')) d = '0' + d;
  return /^0\d{7,13}$/.test(d) ? d : null;
}

export function normalizeBank(raw) {
  // buang 'a.n. Nama' (bisa berisi 'Dana' dll.) sebelum cari nama bank
  const s = String(raw || '')
    .replace(/\ba\.?\s?n\.?\s[^,;\d()-]*/i, ' ')
    .replace(/bank central asia/i, 'BCA');
  const digits = (s.match(/\d[\d\s.-]{4,}\d/)?.[0] || '').replace(/\D/g, '');
  if (digits.length < 6) return null;
  const bank = s.match(BANKS)?.[1]?.toUpperCase() || '';
  return { bank, digits, key: bank ? `${bank}-${digits}` : digits };
}

export function normalizeDomain(raw) {
  const d = String(raw || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/^www\./, '')
    .split(/[/?#:]/)[0];
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(d) ? d : null;
}

export function normalizeCompany(raw) {
  const slug = String(raw || '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_|_$/g, '');
  return slug.length >= 3 ? `COMP-${slug}` : null;
}

/** Semua variasi normalized_value yang mungkin tersimpan untuk satu entitas. */
export function candidateKeys(type, raw) {
  if (type === 'phone') {
    const p = normalizePhone(raw);
    return p ? [p, `62${p.slice(1)}`, `+62${p.slice(1)}`] : [];
  }
  if (type === 'bank_account') {
    const b = normalizeBank(raw);
    return b ? [...new Set([b.key, b.digits, `${b.bank}${b.digits}`])] : [];
  }
  if (type === 'domain') {
    const d = normalizeDomain(raw);
    return d ? [d] : [];
  }
  const c = normalizeCompany(raw);
  return c ? [c] : [];
}

export function matches(type, raw, entry) {
  if (entry.entity_type !== type) return false;
  if (type === 'bank_account') {
    const a = normalizeBank(raw);
    const b = normalizeBank(entry.normalized_value);
    return !!a && !!b && a.digits === b.digits && (!a.bank || !b.bank || a.bank === b.bank);
  }
  return candidateKeys(type, raw).includes(entry.normalized_value);
}

const PHONE_RUN = /(?<!\d)(?:\+?62|0)[ .-]?8(?:[ .-]?\d){7,11}(?!\d)/g;
const BANK_RUN = /(?<!\d)\d(?:[ .-]?\d){5,19}(?!\d)/g;
const DOMAIN_RUN = /\b((?:[a-z0-9-]+\.)+(?:com|co\.id|id|net|org|xyz|info|site|online|shop|biz|me|app|link|click|top|store|live|cc))\b(?:\/\S*)?/gi;
const URL_RUN = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
const RP_BEFORE = /\bRp\.?\s*$/i;
const BANK_BEFORE = new RegExp(`${BANKS.source}[\\s.:#-]*$`, 'i');
const BANK_AFTER = new RegExp(`^[\\s.,:;()-]*${BANKS.source}`, 'i');
const REK_BEFORE = /\brek(?:ening)?\b[\s.:#-]*$/i;
// Format ribuan (5.000.000, 62.800.000.000) adalah nominal uang, bukan nomor
const DOTTED = /^\d{1,3}(\.\d{3})+$/;

/**
 * Ekstrak nomor HP, rekening, dan domain dari teks bebas.
 * Rekening hanya bila dekat nama bank / 'rek' / 'rekening', atau bila seluruh input berupa angka.
 * Angka setelah 'Rp' dan angka di dalam URL bukan rekening.
 */
export function extractEntities(text) {
  const str = String(text || '');
  const found = [];
  const phoneSpans = [];
  for (const m of str.matchAll(PHONE_RUN)) {
    if (RP_BEFORE.test(str.slice(Math.max(0, m.index - 25), m.index)) || DOTTED.test(m[0])) continue;
    const value = normalizePhone(m[0]);
    if (!value) continue;
    phoneSpans.push([m.index, m.index + m[0].length]);
    found.push({ type: 'phone', value });
  }
  const urlSpans = [];
  for (const m of str.matchAll(URL_RUN)) urlSpans.push([m.index, m.index + m[0].length]);
  for (const m of str.matchAll(DOMAIN_RUN)) {
    urlSpans.push([m.index, m.index + m[0].length]);
    const value = normalizeDomain(m[1]);
    if (value) found.push({ type: 'domain', value });
  }

  const inSpan = (i, spans) => spans.some(([s, e]) => i >= s && i < e);
  const whole = /^\d[\d\s.-]*$/.test(str.trim());
  for (const m of str.matchAll(BANK_RUN)) {
    const at = m.index;
    const end = at + m[0].length;
    if (inSpan(at, phoneSpans) || inSpan(at, urlSpans)) continue;
    const before = str.slice(Math.max(0, at - 25), at);
    if (RP_BEFORE.test(before)) continue;
    const bankBefore = before.match(BANK_BEFORE)?.[1] || '';
    const rekBefore = REK_BEFORE.test(before);
    // Ribuan hanya rekening bila 'rek' atau nama bank ada SEBELUM angka
    if (DOTTED.test(m[0]) && !rekBefore && !bankBefore) continue;
    const bank = (bankBefore || str.slice(end, end + 25).match(BANK_AFTER)?.[1] || '').toUpperCase();
    if (!bank && !rekBefore && !whole) continue;
    const digits = m[0].replace(/\D/g, '');
    if (digits.length < 6) continue;
    found.push({ type: 'bank_account', value: bank ? `${bank} ${digits}` : digits, bank });
  }

  const seen = new Set();
  return found.filter((e) => {
    const k = `${e.type}:${e.value}`;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

export const UNVERIFIED = 'Unverified Scan';

/** Hanya status ini yang boleh menandai merah / menaikkan skor. */
export const isConfirmed = (status) => status !== UNVERIFIED && status !== 'Investigation';

/** Dua angka sama panjang yang hanya berbeda di 3 digit terakhir (identik tidak termasuk). */
export function isNearNumber(a, b) {
  if (!a || !b || a.length !== b.length || a === b) return false;
  const first = [...a].findIndex((c, i) => c !== b[i]);
  return first >= a.length - 3;
}

/** Peringatan 'mirip', bukan catatan pasti. Hanya untuk entri terkonfirmasi. */
export function nearMatch(type, raw, entry) {
  if (entry.entity_type !== type || !isConfirmed(entry.highest_risk_status)) return false;
  if (type === 'phone') {
    const a = normalizePhone(raw);
    const b = normalizePhone(entry.normalized_value);
    return !!a && !!b && isNearNumber(a, b);
  }
  if (type === 'bank_account') {
    const a = normalizeBank(raw);
    const b = normalizeBank(entry.normalized_value);
    return !!a && !!b && (!a.bank || !b.bank || a.bank === b.bank) && isNearNumber(a.digits, b.digits);
  }
  return false;
}

/** Skor minimum bila ada kecocokan terverifikasi. Hasil auto-save AI tidak menaikkan skor. */
export function boostScore(score, hits) {
  let out = score;
  for (const h of hits) {
    if (!isConfirmed(h.entry.highest_risk_status)) continue;
    out = Math.max(out, h.type === 'company_name' ? 70 : 85);
  }
  return out;
}
