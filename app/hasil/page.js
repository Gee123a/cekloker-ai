'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { CountUp, Bar } from '../../components/Fx';
import { normalizePhone } from '../../lib/entities';
import { Circled } from '../../components/Ink';

const DEFAULT_RESULT = {
  scanId: '#0001',
  score: 87,
  stamp: 'Kemungkinan besar penipuan',
  modus: 'Tugas review e-commerce',
  engine: 'Hybrid Radar Matcher (550 Kasus Empiris)',
  rows: [
    ['Nomor WA', '0821-1758-183', 'Sudah dilaporkan', true, '/radar'],
    ['Rekening', 'Mandiri - 883056365 a.n. Pribadi', 'Sudah dilaporkan', true, '/radar'],
    ['Perusahaan', 'PT Samudera Logistik Indo', '51 laporan terkait', true, '/radar'],
    ['Data diminta', 'Foto KTP + deposit / file .APK', 'Bahaya Tinggi', true, null],
  ],
  flags: [
    ['Komisi tak wajar.', 'Rp 500 ribu per hari hanya untuk like video atau tugas ringan.'],
    ['Minta deposit.', 'Harus transfer dulu untuk bisa lanjut atau mencairkan komisi.'],
    ['Rekening tercatat.', 'Sudah ada di database laporan korban CekLoker.ai.'],
    ['Minta KTP & selfie.', 'Rawan disalahgunakan untuk pengajuan pinjol ilegal atas namamu.'],
  ],
  recommendation:
    'Jangan transfer dan jangan kirim data pribadi. Hentikan percakapan, lalu laporkan agar pelamar lain terlindungi.',
};

// Cek mandiri dari browser pengunjung; tidak ada proxy lewat server kita.
function externalLinks(jenis, value) {
  if (jenis === 'Nomor WA') {
    const p = normalizePhone(value);
    if (!p) return [];
    return [
      ['GetContact', 'https://web.getcontact.com/'],
      ['Truecaller', `https://www.truecaller.com/search/id/${p.slice(1)}`],
    ];
  }
  return jenis === 'Rekening' ? [['CekRekening', 'https://cekrekening.id/']] : [];
}

export default function Hasil() {
  const [img, setImg] = useState(null);
  const [res, setRes] = useState(DEFAULT_RESULT);
  // Baris dari hasil scan asli saja; null berarti data demo (tidak dipakai untuk prefill).
  const [realRows, setRealRows] = useState(null);

  // State untuk form 'Kirim Hasil Pemeriksaan ke Email'
  const [email, setEmail] = useState('');
  const [sending, setSending] = useState(false);
  const [sentSuccess, setSentSuccess] = useState(false);
  const [sentEmail, setSentEmail] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [toast, setToast] = useState(null);

  useEffect(() => {
    try {
      const savedImg = sessionStorage.getItem('cl_img');
      if (savedImg) setImg(savedImg);
      const savedRes = sessionStorage.getItem('cl_result');
      if (savedRes) {
        const parsed = JSON.parse(savedRes);
        if (parsed && typeof parsed === 'object') {
          if (Array.isArray(parsed.rows)) setRealRows(parsed.rows);
          setRes((prev) => ({
            ...prev,
            ...parsed,
            score: parsed.score !== undefined ? Number(parsed.score) : prev.score,
            flags: parsed.flags || parsed.red_flags || prev.flags,
            rows: parsed.rows || prev.rows,
          }));
        }
      }
    } catch {}
  }, []);

  // Auto-dismiss floating toast after 4s
  useEffect(() => {
    if (toast) {
      const t = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(t);
    }
  }, [toast]);

  // Lewat sessionStorage supaya nomor/rekening tidak masuk URL
  const prefillReport = () => {
    const rows = res.rows || [];
    const row = ['Nomor WA', 'Rekening', 'Perusahaan'].map((t) => rows.find((r) => r[0] === t)).find(Boolean);
    try {
      sessionStorage.setItem('cl_report', JSON.stringify({ entity: row?.[1] || '', modus: res.modus || '' }));
    } catch {}
  };

  // Nomor WA dan rekening untuk /darurat, lewat sessionStorage (bukan URL).
  const saveEmergency = () => {
    try {
      if (!realRows) return sessionStorage.removeItem('cl_emergency');
      // Hanya prefill bila tepat satu baris: OCR bisa memuat nomor/rekening korban sendiri
      const pick = (t) => {
        const rows = realRows.filter((r) => r[0] === t);
        return rows.length === 1 ? String(rows[0][1] ?? '') : '';
      };
      sessionStorage.setItem('cl_emergency', JSON.stringify({ phone: pick('Nomor WA'), account: pick('Rekening') }));
    } catch {}
  };

  const handleSendEmail = async (e) => {
    e.preventDefault();
    const cleanEmail = email.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!cleanEmail || !emailRegex.test(cleanEmail)) {
      setErrorMsg('Masukkan alamat email yang valid.');
      return;
    }

    setErrorMsg('');
    setSending(true);

    try {
      const payload = {
        email: cleanEmail,
        recipient: cleanEmail,
        scanId: res.scanId || '#0001',
        score: res.score ?? 87,
        stamp: res.stamp || 'Kemungkinan besar penipuan',
        modus: res.modus || 'Tugas review e-commerce',
        red_flags: Array.isArray(res.flags)
          ? res.flags.map((f) => (Array.isArray(f) ? { indicator: f[0], evidence: f[1] } : f))
          : [],
        flags: res.flags || [],
        recommendation: res.recommendation || '',
      };

      const response = await fetch('/api/mail/send-result', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = await response.json();
      if (response.ok && data?.ok) {
        setSentSuccess(true);
        setSentEmail(cleanEmail);
        setToast({
          type: 'success',
          message: `Hasil terkirim ke ${cleanEmail}.`,
        });
      } else {
        const msg = data?.error || 'Gagal mengirim email hasil pemeriksaan.';
        setErrorMsg(msg);
        setToast({
          type: 'error',
          message: msg,
        });
      }
    } catch (err) {
      const msg = 'Terjadi kesalahan koneksi saat mengirim email: ' + (err?.message || 'Offline');
      setErrorMsg(msg);
      setToast({
        type: 'error',
        message: msg,
      });
    } finally {
      setSending(false);
    }
  };

  const score = Number(res.score) || 0;
  const tone = score >= 70 ? 'r' : score >= 40 ? 'a' : 'g';
  const isDemo = !realRows && res.scanId === DEFAULT_RESULT.scanId;
  const rows = res.rows || DEFAULT_RESULT.rows;
  const flags = res.flags || DEFAULT_RESULT.flags;

  return (
    <section className="w sec">
      <h1 className="ttl">Hasil pemeriksaan {res.scanId || '#0001'}</h1>
      <p className="mu sm">{res.engine || 'AI Vision dan Radar Blacklist'}</p>
      {isDemo && (
        <p className="demo-note">Ini contoh hasil. <Link href="/scanner" className="lnk">Periksa loker kamu sendiri</Link></p>
      )}

      <div className="verdict-grid mt">
        <div className={`card verdict-card tone-${tone}`}>
          <h2 className="h2" style={{ marginBottom: 4 }}>Skor risiko penipuan</h2>
          <Circled><span className="big"><CountUp to={score} suffix="%" /></span></Circled>
          <Bar value={score} tone={tone} />
          <div className="scale mu sm"><span>Aman</span><span>Waspada</span><span>Bahaya</span></div>
          <span className="stamp">{res.stamp}</span>
          <p className="modus-line"><span className="mu">Mirip modus </span><b>{res.modus}</b></p>
        </div>
        <figure className="card">
          <figcaption><b>Bukti yang kamu unggah</b></figcaption>
          <div className="hatch">
            {img ? <img src={img} alt="Screenshot yang diunggah" className="prev" /> : <span className="mu sm">{res.scanId !== DEFAULT_RESULT.scanId ? 'Diperiksa dari teks yang ditempel' : 'Contoh: screenshot_chat.png'}</span>}
          </div>
        </figure>
      </div>

      <div className="card mb">
        <h2 className="h2">Yang kami temukan</h2>
        <div className="sc">
          <table className="tbl">
            <thead><tr><th>Jenis</th><th>Isi</th><th>Hasil cek</th></tr></thead>
            <tbody>
              {rows.length > 0 ? (
                rows.map(([j, v, t, red, href], idx) => (
                  <tr key={`${j}-${idx}`} className="ro">
                    <td>{j}</td>
                    <td>
                      <span className="m">{red ? <mark className="hl">{v}</mark> : v}</span>
                      {externalLinks(j, v).map(([label, url]) => (
                        <a key={label} href={url} target="_blank" rel="noopener noreferrer" className="sm lnk" style={{ display: 'inline-block', marginLeft: 12 }}>
                          {label} ↗
                        </a>
                      ))}
                    </td>
                    <td>{href ? <Link href={href} className="tag r">{t}</Link> : <span className={`tag ${red ? 'r' : ''}`}>{t}</span>}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={3} className="mu">Tidak ada nomor, rekening, atau perusahaan mencurigakan di bukti ini.</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="mu sm" style={{ marginBottom: 0 }}>“Belum ada laporan” bukan berarti aman. Tetap verifikasi lewat kanal resmi.</p>
      </div>

      <div className="split s11">
        <div className="card">
          <h2 className="h2">Tanda bahaya ({flags.length})</h2>
          {flags.length > 0 ? (
            <ul className="flags">
              {flags.map(([a, b], i) => (<li key={`${a}-${i}`}><b>{a}</b> {b}</li>))}
            </ul>
          ) : (
            <p className="mu">Tidak ada tanda bahaya di bukti ini. Tetap verifikasi lewat kanal resmi perusahaan.</p>
          )}
        </div>
        <div className="card tint">
          <h2 className="h2">Yang sebaiknya kamu lakukan</h2>
          <p style={{ fontSize: 18, marginBottom: 20 }}>{res.recommendation || DEFAULT_RESULT.recommendation}</p>
          <div className="chips" style={{ marginBottom: 0 }}>
            <Link href="/lapor" className="btn r" onClick={prefillReport}>Laporkan entitas ini</Link>
            <Link href="/darurat?kasus=transfer" className="btn k" onClick={saveEmergency}>Saya sudah transfer</Link>
            <Link href="/darurat?kasus=data" className="btn k" onClick={saveEmergency}>Saya sudah kirim KTP</Link>
            <Link href="/scanner" className="btn k">Cek loker lain</Link>
          </div>
        </div>
      </div>

      <div className="card mt">
        <h2 className="h2" style={{ marginBottom: 4 }}>Kirim hasil ke email</h2>
        <p className="mu sm">Simpan salinannya sebagai bukti, atau teruskan ke teman dan keluarga.</p>
        {sentSuccess ? (
          <div className="sent" role="status">
            <span>Hasil terkirim ke <b>{sentEmail}</b>. Cek kotak masuk atau folder spam.</span>
            <button type="button" className="btn k" onClick={() => { setSentSuccess(false); setEmail(''); }}>Kirim ke email lain</button>
          </div>
        ) : (
          <form onSubmit={handleSendEmail} style={{ marginTop: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'flex-start' }}>
            <div style={{ flex: '1 1 300px' }}>
              <label className="lbl" htmlFor="email" style={{ position: 'absolute', left: -9999 }}>Alamat email</label>
              <input
                id="email"
                type="email"
                required
                className="in"
                placeholder="nama@gmail.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); if (errorMsg) setErrorMsg(''); }}
                disabled={sending}
              />
              {errorMsg && <p className="err" style={{ marginTop: 6 }}>{errorMsg}</p>}
            </div>
            <button type="submit" className="btn" disabled={sending || !email.trim()}>
              {sending ? 'Mengirim…' : 'Kirim hasil'}
            </button>
          </form>
        )}
      </div>

      {toast && <div role="status" className={`toast ${toast.type}`}>{toast.message}</div>}
    </section>
  );
}
