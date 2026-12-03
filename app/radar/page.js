'use client';

import { createClient } from '@supabase/supabase-js';
import Link from 'next/link';
import { useEffect, useState } from 'react';

const FILTERS = ['Semua', 'Nomor', 'Rekening', 'Perusahaan'];
const rupiah = (n) => (n ? `Rp ${Number(n).toLocaleString('id-ID')}` : '-');
const statusLabel = (s) => (s === 'Unverified Scan' ? 'Belum diverifikasi' : s);

export default function Radar() {
  const [q, setQ] = useState(null); // null sampai ?q= terbaca
  const [filter, setFilter] = useState('Semua');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [tick, setTick] = useState(0); // naik tiap ada perubahan di database
  const [live, setLive] = useState(false);

  // Supabase Realtime hanya jadi sinyal: data tetap diambil lewat /api/radar supaya aturan tampilan server berlaku
  useEffect(() => {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key || url.includes('placeholder')) return;
    const supabase = createClient(url, key);
    const channel = supabase
      .channel('radar')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'blacklist_entities' }, () => setTick((n) => n + 1))
      .subscribe((status) => setLive(status === 'SUBSCRIBED'));
    return () => {
      supabase.removeChannel(channel);
    };
  }, []);

  useEffect(() => {
    setQ(new URLSearchParams(window.location.search).get('q') || '');
  }, []);

  useEffect(() => {
    if (q === null) return;
    const ctl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/radar?${new URLSearchParams({ q, filter })}`, { signal: ctl.signal });
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error();
        setData(json);
        setErr('');
      } catch (e) {
        if (e.name !== 'AbortError') setErr('Gagal memuat data radar. Coba lagi.');
      }
    }, 250);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q, filter, tick]);

  return (
    <section className="w sec">
      <h1 className="ttl">Radar Blacklist</h1>
      <p className="lead">Cari nomor, rekening, atau perusahaan yang pernah dilaporkan.</p>

      <label className="lbl" htmlFor="q">Cari entitas</label>
      <input id="q" type="search" className="in mb" value={q || ''} onChange={(e) => setQ(e.target.value)} placeholder="0812…, 228959768, atau nama PT" />
      <div className="chips">
        {FILTERS.map((f) => (
          <button key={f} type="button" aria-pressed={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      {err && <p className="err" role="alert">{err}</p>}

      <div className="card mb">
        <div className="sc">
          <table className="tbl">
            <thead><tr><th>Entitas</th><th>Tipe</th><th>Modus</th><th>Laporan</th><th>Kerugian</th><th>Status</th></tr></thead>
            <tbody>
              {!data ? (
                <tr><td colSpan={6} className="mu">Memuat…</td></tr>
              ) : data.rows.length === 0 ? (
                <tr><td colSpan={6} className="mu">Tidak ditemukan. Belum tercatat bukan berarti aman.</td></tr>
              ) : (
                data.rows.map(([type, label, modus, count, loss, status], i) => (
                  <tr key={`${label}-${i}`} className="ro">
                    <td className="m">{type === 'Perusahaan' ? <Link href={`/radar/trail?company=${encodeURIComponent(label)}`}>{label}</Link> : label}</td><td>{type}</td><td>{modus}</td><td>{count}</td><td>{rupiah(loss)}</td>
                    <td><span className={`tag ${/Unverified|Investigation/.test(status) ? 'w2' : 'r'}`}>{statusLabel(status)}</span></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        {data && <p className="mu sm">Sumber: {data.source}{live ? ' · Realtime aktif' : ''}</p>}
      </div>

      {data?.feed?.length > 0 && (
        <div className="card mb">
          <h2 className="h2">Laporan terbaru</h2>
          <div className="lst">
            {data.feed.map(([who, what], i) => (
              <div key={i}><b className="m">{who}</b> <span className="mu">{what}</span></div>
            ))}
          </div>
        </div>
      )}

      <Link href="/lapor" className="btn r">Laporkan kasus</Link>
    </section>
  );
}
