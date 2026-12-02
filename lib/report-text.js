// Pure: tanpa akses DOM/jaringan. Field kosong jadi '[isi]'.
const or = (v) => (String(v ?? '').trim() || '[isi]');

export function buildReport({ kasus, suspect, bank, account, amount, date, chronology }) {
  const transfer = kasus === 'transfer';
  const lines = [
    'LAPORAN PENIPUAN LOKER',
    `Jenis kejadian: ${transfer ? 'Sudah transfer' : 'Sudah kirim KTP/data'}`,
    `Nomor pelaku: ${or(suspect)}`,
  ];
  if (transfer) {
    lines.push(`Bank/e-wallet saya: ${or(bank)}`);
    lines.push(`Rekening tujuan: ${or(account)}`);
    lines.push(`Jumlah: ${or(amount)}`);
  }
  lines.push(`Tanggal: ${or(date)}`, 'Kronologi:', or(chronology));
  return lines.join('\n');
}
