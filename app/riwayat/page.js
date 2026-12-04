'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { supabaseBrowser } from '../../lib/supabase-browser';

export default function Riwayat() {
  const [user, setUser] = useState(undefined); // undefined = belum diketahui
  const [google, setGoogle] = useState(null); // provider aktif di Supabase?
  const [scans, setScans] = useState(null);
  const [images, setImages] = useState({}); // path -> signed URL
  const [err, setErr] = useState('');

  useEffect(() => {
    const supabase = supabaseBrowser();
    if (!supabase) {
      setUser(null);
      setGoogle(false);
      return;
    }
    const { data } = supabase.auth.onAuthStateChange((_event, session) => setUser(session?.user || null));
    // Tombol hanya tampil kalau Google sudah diaktifkan, supaya tidak mengarah ke halaman error
    fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY } })
      .then((r) => r.json())
      .then((s) => setGoogle(!!s?.external?.google))
      .catch(() => setGoogle(false));
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!user) return setScans(null);
    // Row Level Security membatasi baris; filter user_id supaya scan tamu tidak ikut
    supabaseBrowser()
      .from('scam_scans')
      .select('id, created_at, risk_score, risk_status, primary_modus, ocr_extracted_text, image_storage_path')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(30)
      .then(({ data, error }) => {
        if (error) return setErr('Gagal memuat riwayat.');
        setScans(data);
        // Bucket privat: link sementara 1 jam, dibatasi RLS ke folder milik user
        const paths = data.map((s) => s.image_storage_path).filter(Boolean);
        if (!paths.length) return;
        supabaseBrowser()
          .storage.from('scan-images')
          .createSignedUrls(paths, 3600)
          .then((r) => setImages(Object.fromEntries((r.data || []).map((f) => [f.path, f.signedUrl]))));
      });
  }, [user?.id]);

  const signIn = async () => {
    const { error } = await supabaseBrowser().auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: `${window.location.origin}/riwayat` },
    });
    if (error) setErr('Gagal masuk dengan Google.');
  };

  return (
    <section className="w sec" style={{ maxWidth: 720 }}>
      <h1 className="ttl">Riwayat scan saya</h1>
      {err && <p className="err" role="alert">{err}</p>}

      {user === undefined && <p className="mu">Memuat…</p>}

      {user === null && (
        <div className="card">
          <p className="mb">Masuk supaya hasil scan berikutnya, termasuk screenshot-nya, tersimpan di akunmu.</p>
          {google === false ? (
            <p className="mu sm">Login Google belum diaktifkan.</p>
          ) : (
            <button type="button" className="btn" onClick={signIn} disabled={!google}>Masuk dengan Google</button>
          )}
        </div>
      )}

      {user && (
        <>
          <div className="chips">
            <span className="mu sm">{user.email}</span>
            <button type="button" className="chip" onClick={() => supabaseBrowser().auth.signOut()}>Keluar</button>
          </div>
          <div className="card mb">
            {!scans ? (
              <p className="mu">Memuat…</p>
            ) : scans.length === 0 ? (
              <p className="mu">Belum ada scan. <Link href="/scanner">Scan sekarang</Link></p>
            ) : (
              <div className="lst">
                {scans.map((s) => (
                  <div key={s.id}>
                    <b>{s.risk_score}/100 · {s.risk_status}</b>{' '}
                    <span className="mu">{s.primary_modus} · {new Date(s.created_at).toLocaleString('id-ID')}</span>
                    {images[s.image_storage_path] && (
                      <a href={images[s.image_storage_path]} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginTop: 8 }}>
                        <img src={images[s.image_storage_path]} alt="Screenshot yang di-scan" className="prev" />
                      </a>
                    )}
                    {s.ocr_extracted_text && (
                      <details style={{ marginTop: 8 }}>
                        <summary className="sm" style={{ cursor: 'pointer', color: 'var(--blue)' }}>Lihat isi yang di-scan</summary>
                        <p className="sm" style={{ whiteSpace: 'pre-wrap', margin: '8px 0 0' }}>{s.ocr_extracted_text}</p>
                      </details>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </section>
  );
}
