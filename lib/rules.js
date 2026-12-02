// Aturan deterministik di atas teks OCR. Hanya menaikkan skor, tidak pernah menurunkan.
const NEGATED = /\b(tidak|tanpa|bukan|jangan|waspada|hati-?hati)\b/i;
const BRANDS = /\b(BUMN|pertamina|PLN|KAI|telkom|freeport|PT\.?\s?Pos)\b/i;
const FREE_MAIL = /[\w.+-]+@(gmail|yahoo|hotmail|outlook)\.(com|co\.id)\b/i;

const RULES = [
  { score: 85, title: 'File APK terdeteksi.', desc: 'Lowongan resmi tidak mengirim file aplikasi .apk.', test: (s) => /[\w)-]\.apk\b/i.test(s) },
  { score: 75, title: 'Biaya tiket/travel.', desc: 'Pelamar diminta membayar tiket atau travel.', test: (s) => /(tiket|travel|akomodasi)/i.test(s) && /(transfer|bayar|reimburse|diganti|ditanggung peserta)/i.test(s) },
  { score: 70, title: 'Minta KTP dan selfie.', desc: 'Rawan dipakai untuk pinjol atas nama pelamar.', test: (s) => /selfie.{0,40}ktp|ktp.{0,40}selfie/i.test(s) },
];

export function applyRules(text) {
  // Pecah per kalimat supaya 'tidak dipungut biaya tiket' tidak kena
  const sentences = String(text || '').split(/\n|(?<=[.!?])\s+/).filter((s) => !NEGATED.test(s));
  const hits = RULES.filter((r) => sentences.some(r.test));
  const all = String(text || '');
  if (BRANDS.test(all) && FREE_MAIL.test(all)) {
    hits.push({ score: 75, title: 'Email tidak resmi.', desc: 'Mencatut BUMN/perusahaan besar tetapi memakai email gratisan.' });
  }
  return { floor: Math.max(0, ...hits.map((h) => h.score)), flags: hits.map((h) => [h.title, h.desc]) };
}
