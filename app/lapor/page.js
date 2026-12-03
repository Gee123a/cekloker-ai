'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

// Harus sama dengan kunci MODUS_NORMALIZE di app/api/report/route.js
const MODUS = ['Tugas review e-commerce', 'Like video & deposit', 'APK surat panggilan', 'Admin berkedok pinjol', 'Loker BUMN & tiket travel', 'Call center luar negeri', 'Lainnya'];
const PLATFORMS = ['WhatsApp', 'Telegram', 'SMS', 'Instagram DM', 'Facebook Jobs', 'Threads', 'LinkedIn InMail'];
const EMPTY = { entity: '', modus: MODUS[0], platform: PLATFORMS[0], city: '', loss: '', chronology: '' };

function guessModus(text) {
  const t = String(text).toLowerCase();
  const rules = [[/apk/, 2], [/pinjol/, 3], [/bumn|pertamina|travel/, 4], [/kamboja|luar negeri/, 5], [/like|subscribe/, 1], [/review|commerce/, 0]];
  return MODUS[rules.find(([re]) => re.test(t))?.[1] ?? MODUS.length - 1];
}

export default function Lapor() {
  const [form, setForm] = useState(EMPTY);
  const [sending, setSending] = useState(false);
  const [done, setDone] = useState(null);
  const [err, setErr] = useState('');
  const [proof, setProof] = useState(null);

  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem('cl_report'));
      if (saved) setForm((f) => ({ ...f, entity: saved.entity, modus: guessModus(saved.modus) }));
    } catch {}
  }, []);

  const field = (name) => ({
    id: name,
    className: 'in',
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });

  const submit = async (e) => {
    e.preventDefault();
    setSending(true);
    setErr('');
    try {
      let init = { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form) };
      if (proof) {
        const body = new FormData();
        for (const [k, v] of Object.entries(form)) body.append(k, v);
        body.append('proof', proof);
        init = { method: 'POST', body };
      }
      const res = await fetch('/api/report', init);
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error);
      setDone(json);
      try { sessionStorage.removeItem('cl_report'); } catch {}
    } catch (e2) {
      setErr(e2.message || 'Gagal mengirim laporan. Coba lagi.');
    } finally {
      setSending(false);
    }
  };

  return (
    <section className="w sec" style={{ maxWidth: 720 }}>
      <h1 className="ttl">Laporkan penipuan loker</h1>
      {done ? (
        <div className="card" role="status">
          <h2 className="h2">Laporan {done.reportCode} diterima</h2>
          <p className="mb">
            {done.savedToSupabase
              ? 'Tersimpan dan menunggu verifikasi sebelum tampil di Radar.'
              : 'Hanya tersimpan sementara di server (database gagal menyimpan).'}
          </p>
          {done.proofSent && <p className="mb">{done.proofSaved ? 'Bukti screenshot tersimpan secara privat.' : 'Bukti screenshot gagal disimpan.'}</p>}
          <div className="chips">
            <Link href="/radar" className="btn">Lihat Radar</Link>
            <button type="button" className="btn k" onClick={() => { setDone(null); setForm(EMPTY); setProof(null); }}>Lapor lagi</button>
          </div>
        </div>
      ) : (
        <form className="card fld" onSubmit={submit}>
          <div><label className="lbl" htmlFor="entity">Nomor, rekening, atau nama perusahaan</label><input {...field('entity')} required maxLength={120} /></div>
          <div><label className="lbl" htmlFor="modus">Modus</label><select {...field('modus')}>{MODUS.map((m) => <option key={m}>{m}</option>)}</select></div>
          <div><label className="lbl" htmlFor="platform">Dihubungi lewat</label><select {...field('platform')}>{PLATFORMS.map((p) => <option key={p}>{p}</option>)}</select></div>
          <div><label className="lbl" htmlFor="city">Kota (opsional)</label><input {...field('city')} maxLength={60} /></div>
          <div><label className="lbl" htmlFor="loss">Kerugian dalam rupiah (opsional)</label><input {...field('loss')} inputMode="numeric" /></div>
          <div><label className="lbl" htmlFor="chronology">Kronologi</label><textarea {...field('chronology')} required rows={5} maxLength={3000} /></div>
          <div>
            <label className="lbl" htmlFor="proof">Screenshot bukti (opsional, maks 5 MB)</label>
            <input id="proof" type="file" className="in" accept="image/png,image/jpeg,image/webp" onChange={(e) => setProof(e.target.files?.[0] || null)} />
            <p className="mu sm">Disimpan privat, tidak tampil di Radar.</p>
          </div>
          {err && <p className="err" role="alert">{err}</p>}
          <button type="submit" className="btn r" disabled={sending}>{sending ? 'Mengirim…' : 'Kirim laporan'}</button>
        </form>
      )}
    </section>
  );
}
