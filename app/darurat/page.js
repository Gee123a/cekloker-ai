'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { BANK_OPTIONS, HOTLINES, OJK } from '../../lib/hotlines';
import { buildReport } from '../../lib/report-text';

const KASUS = {
  transfer: { label: 'Saya sudah transfer', steps: [
    'Telepon bank atau e-wallet kamu sekarang untuk minta pemblokiran.',
    'Laporkan ke Indonesia Anti-Scam Centre (iasc.ojk.go.id).',
    'Simpan chat dan bukti transfer (screenshot, mutasi).',
    'Lapor ke polisi atau patrolisiber.id.',
  ] },
  data: { label: 'Saya sudah kirim KTP/data', steps: [
    'Jangan kirim data atau foto tambahan.',
    'Ganti password dan PIN; aktifkan verifikasi dua langkah.',
    'Simpan bukti: screenshot chat, nomor pelaku, dan data yang sudah terkirim.',
    'Cek SLIK OJK untuk pinjaman yang tidak kamu kenal.',
    'Hubungi OJK 157.',
  ] },
};

const LINKS = [
  ['Lapor ke IASC', 'https://iasc.ojk.go.id'],
  ['Cek rekening', 'https://cekrekening.id'],
  ['Patroli Siber', 'https://patrolisiber.id'],
];

export default function Darurat() {
  const [kasus, setKasus] = useState(null);
  const [bank, setBank] = useState(BANK_OPTIONS[0]);
  const [suspect, setSuspect] = useState('');
  const [account, setAccount] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [chronology, setChronology] = useState('');
  const [copied, setCopied] = useState(null);

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('kasus');
    if (q === 'transfer' || q === 'data') setKasus(q);
    try {
      const saved = JSON.parse(sessionStorage.getItem('cl_emergency'));
      if (saved && typeof saved === 'object') {
        setSuspect(String(saved.phone ?? ''));
        setAccount(String(saved.account ?? ''));
      }
    } catch {}
  }, []);

  const text = kasus && buildReport({ kasus, suspect, bank, account, amount, date, chronology });
  const tel = kasus === 'transfer' ? HOTLINES[bank]?.tel : null;

  const copy = async () => {
    let ok = false;
    try {
      await navigator.clipboard.writeText(text);
      ok = true;
    } catch {}
    if (!ok) {
      const el = document.getElementById('report');
      el.focus();
      el.select();
      try {
        ok = document.execCommand('copy');
      } catch {}
    }
    setCopied(ok ? 'ok' : 'fail');
  };

  return (
    <section className="w sec" style={{ maxWidth: 760 }}>
      <h1 className="ttl">Kit darurat penipuan</h1>
      <p className="mu mb">Pilih situasi kamu. Bertindak cepat meningkatkan peluang dana atau akun terselamatkan.</p>

      <div className="chips">
        {Object.entries(KASUS).map(([key, v]) => (
          <button key={key} type="button" className={`chip ${kasus === key ? 'on' : ''}`} aria-pressed={kasus === key} onClick={() => setKasus(key)}>
            {v.label}
          </button>
        ))}
      </div>

      <div className="card tint mb" role="note">
        <b>Peringatan:</b> jangan percaya nomor dari iklan pencarian atau chat. Jangan pernah memberi OTP atau PIN.
        <div className="chips" style={{ marginTop: 12, marginBottom: 0 }}>
          <a href={`tel:${OJK.tel}`} className="btn r">Telepon OJK {OJK.tel}</a>
          <a href={OJK.iasc} target="_blank" rel="noopener noreferrer" className="btn k">iasc.ojk.go.id</a>
        </div>
      </div>

      {!kasus && <p className="mu">Pilih salah satu situasi di atas untuk melihat langkah yang perlu diambil.</p>}

      {kasus === 'transfer' && (
        <div className="card fld mb">
          <div>
            <label className="lbl" htmlFor="bank">Bank atau e-wallet yang kamu pakai untuk transfer</label>
            <select id="bank" className="in" value={bank} onChange={(e) => setBank(e.target.value)}>
              {BANK_OPTIONS.map((b) => <option key={b}>{b}</option>)}
            </select>
          </div>
          {tel ? (
            <a href={`tel:${tel}`} className="btn r l" style={{ textAlign: 'center' }}>Telepon {bank}: {tel}</a>
          ) : (
            <p className="sm">Nomor {bank} tidak kami tampilkan karena belum terverifikasi. Telepon nomor yang tertera di kartu ATM atau di dalam aplikasi resmi {bank}.</p>
          )}
          <div>
            <label className="lbl" htmlFor="account">
              Rekening atau nomor tujuan transfer{account ? ' (cek lagi: pastikan ini milik pelaku)' : ''}
            </label>
            <input id="account" className="in" value={account} onChange={(e) => setAccount(e.target.value)} maxLength={120} />
          </div>
        </div>
      )}

      {kasus && (
        <div className="card mb">
          <h2 className="h2">Langkah sekarang</h2>
          <div className="lst">
            {KASUS[kasus].steps.map((s, i) => (
              <div className="rw" key={s}><span className="nm">{i + 1}</span><span>{s}</span></div>
            ))}
          </div>
        </div>
      )}

      {kasus && (
        <div className="card fld mb">
          <h2 className="h2" style={{ margin: 0 }}>Laporan siap pakai</h2>
          <div>
            <label className="lbl" htmlFor="suspect">
              Nomor WA pelaku{suspect ? ' (cek lagi: pastikan ini milik pelaku)' : ''}
            </label>
            <input id="suspect" className="in" value={suspect} onChange={(e) => setSuspect(e.target.value)} maxLength={40} />
          </div>
          {kasus === 'transfer' && (
            <div>
              <label className="lbl" htmlFor="amount">Jumlah transfer</label>
              <input id="amount" className="in" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Rp 0" maxLength={40} />
            </div>
          )}
          <div>
            <label className="lbl" htmlFor="date">Tanggal kejadian</label>
            <input id="date" className="in" value={date} onChange={(e) => setDate(e.target.value)} maxLength={40} />
          </div>
          <div>
            <label className="lbl" htmlFor="chronology">Kronologi singkat</label>
            <textarea id="chronology" className="in" rows={4} value={chronology} onChange={(e) => setChronology(e.target.value)} maxLength={2000} />
          </div>
          <div>
            <label className="lbl" htmlFor="report">Teks laporan</label>
            <textarea id="report" className="in m sm" rows={10} readOnly value={text} />
          </div>
          <div className="chips" style={{ marginBottom: 0 }}>
            <button type="button" className="btn" onClick={copy}>Salin laporan</button>
            {copied === 'ok' && <span className="sm" role="status">Laporan disalin.</span>}
            {copied === 'fail' && <span className="err" role="alert">Gagal menyalin otomatis. Teks laporan sudah diblok, tekan Cmd+C (atau Ctrl+C) untuk menyalin manual.</span>}
          </div>
          <p className="sm mu">Tidak ada yang dikirim otomatis. Laporan ini hanya disalin ke papan klip kamu.</p>
          <div className="chips" style={{ marginBottom: 0 }}>
            {LINKS.map(([label, href]) => (
              <a key={href} href={href} target="_blank" rel="noopener noreferrer" className="btn k">{label} ↗</a>
            ))}
          </div>
        </div>
      )}

      <Link href="/hasil" className="btn k">Kembali ke hasil</Link>
    </section>
  );
}
