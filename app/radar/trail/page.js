'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';

const rupiah = (n) => `Rp ${Number(n || 0).toLocaleString('id-ID')}`;
const day = (s) => (s ? String(s).slice(0, 10) : '-');

export default function Trail() {
  const [company, setCompany] = useState(null); // null sampai ?company= terbaca
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    setCompany(new URLSearchParams(window.location.search).get('company') || '');
  }, []);

  useEffect(() => {
    if (!company) return;
    const ctl = new AbortController();
    setLoading(true);
    setErr('');
    fetch(`/api/trail?${new URLSearchParams({ company })}`, { signal: ctl.signal })
      .then(async (res) => {
        const json = await res.json();
        if (!res.ok || !json.ok) throw new Error();
        setData(json);
      })
      .catch((e) => {
        if (e.name !== 'AbortError') {
          setData(null);
          setErr('Gagal memuat jejak perusahaan. Coba lagi.');
        }
      })
      .finally(() => {
        if (!ctl.signal.aborted) setLoading(false);
      });
    return () => ctl.abort();
  }, [company]);

  return (
    <section className="w sec">
      <h1 className="ttl">Jejak Perusahaan</h1>
      <p className="lead">Nomor, rekening, dan kota yang terhubung dengan laporan yang menyebut nama perusahaan ini.</p>

      <div className="card mb">
        <p className="mu sm">
          Ini adalah laporan yang <b>menyebut</b> perusahaan ini. Penipu sering mencatut nama perusahaan asli, jadi data ini
          tidak berarti perusahaan tersebut adalah pelaku penipuan.
        </p>
      </div>

      {company === '' && <p className="mu">Perusahaan belum dipilih. Cari dari halaman radar.</p>}
      {err && <p className="err" role="alert">{err}</p>}
      {loading && <p className="mu">Memuat…</p>}

      {data && !loading && (
        data.count === 0 ? (
          <div className="card mb">
            <p className="mu">Belum ada laporan yang menyebut “{data.company}”. Belum tercatat bukan berarti aman.</p>
          </div>
        ) : (
          <>
            <div className="card mb">
              <h2 className="h2">{data.company}</h2>
              <p>
                <b className="m">{data.count}</b> laporan · total kerugian <b className="m" style={{ whiteSpace: 'nowrap' }}>{rupiah(data.totalLoss)}</b>
              </p>
              <p className="mu sm">Pertama {day(data.firstAt)} · Terakhir {day(data.lastAt)}</p>
              <p className="mu sm">Sumber: {data.source}</p>
            </div>

            <div className="card mb">
              <h2 className="h2">Nomor terhubung</h2>
              {data.phones.length ? (
                <div className="chips">{data.phones.map((v) => <span key={v} className="tag m">{v}</span>)}</div>
              ) : (
                <p className="mu">Tidak ada nomor tercatat.</p>
              )}
              <h2 className="h2">Rekening terhubung</h2>
              {data.accounts.length ? (
                <div className="chips">{data.accounts.map((v) => <span key={v} className="tag m">{v}</span>)}</div>
              ) : (
                <p className="mu">Tidak ada rekening tercatat.</p>
              )}
            </div>

            <div className="card mb">
              {[
                ['Kota pelapor', data.cities],
                ['Platform', data.platforms],
                ['Modus', data.modus],
              ].map(([label, items]) => (
                <div key={label} className="mb">
                  <h2 className="h2">{label}</h2>
                  {items.length ? (
                    <table className="tbl">
                      <tbody>
                        {items.map(([name, n]) => (
                          <tr key={name}><td>{name}</td><td>{n} laporan</td></tr>
                        ))}
                      </tbody>
                    </table>
                  ) : (
                    <p className="mu">Tidak ada data.</p>
                  )}
                </div>
              ))}
            </div>
          </>
        )
      )}

      <Link href="/radar" className="btn k">Kembali ke radar</Link>
    </section>
  );
}
