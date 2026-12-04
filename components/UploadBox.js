'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '../lib/supabase-browser';

const STEPS = [
  'Membaca isi bukti',
  'Menganalisis tanda bahaya',
  'Menyusun laporan risiko',
];

// Sama dengan public/sw.js
const SHARE_CACHE = 'cekloker-share-v1';
const SHARE_FAIL = 'Gagal menerima file. Buka CekLoker sekali lalu coba bagikan lagi.';
const SHARE_BAD_IMG = 'Gambar tidak bisa dipakai (maks 5 MB, harus gambar).';

// Salinan kecil untuk sessionStorage (/hasil), agar muat di kuota ~5 MB
const previewCopy = (dataUrl) =>
  new Promise((resolve) => {
    const im = new Image();
    im.onload = () => {
      const s = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(im.naturalWidth * s));
      c.height = Math.max(1, Math.round(im.naturalHeight * s));
      c.getContext('2d').drawImage(im, 0, 0, c.width, c.height);
      resolve(c.toDataURL('image/jpeg', 0.85));
    };
    im.onerror = () => resolve(null);
    im.src = dataUrl;
  });

export default function UploadBox({ withNote = false }) {
  const router = useRouter();
  const input = useRef(null);
  const [img, setImg] = useState(null);
  const [fileName, setFileName] = useState('');
  const [note, setNote] = useState('');
  const [over, setOver] = useState(false);
  const [step, setStep] = useState(-1);
  const [err, setErr] = useState('');
  const [instant, setInstant] = useState(null);
  const [deep, setDeep] = useState(null); // { text, loading, result }
  const sharedHandled = useRef(false);

  // Terima hasil Share to CekLoker (dari public/sw.js). Tidak memulai analisis otomatis.
  useEffect(() => {
    if (sharedHandled.current) return;
    const flag = new URLSearchParams(window.location.search).get('shared');
    if (flag !== '0' && flag !== '1' && flag !== '2') return;
    sharedHandled.current = true;
    window.history.replaceState(null, '', window.location.pathname);
    if (flag === '0') {
      setErr(SHARE_FAIL);
      return;
    }
    (async () => {
      try {
        const cache = await caches.open(SHARE_CACHE);
        const metaRes = await cache.match(`${location.origin}/__share/meta`);
        const imgRes = await cache.match(`${location.origin}/__share/image`);
        await cache.delete(`${location.origin}/__share/meta`);
        await cache.delete(`${location.origin}/__share/image`);
        const meta = metaRes ? await metaRes.json() : null;
        if (meta?.text) setNote(meta.text);
        if (flag === '2') return setErr(SHARE_BAD_IMG);
        if (!meta && !imgRes) return setErr(SHARE_FAIL);
        if (imgRes) {
          const blob = await imgRes.blob();
          load(new File([blob], meta?.fileName || 'screenshot.png', { type: blob.type }));
        }
      } catch {
        setErr(SHARE_FAIL);
      }
    })();
  }, []);

  // Cek cepat ke database saat mengetik teks (tanpa AI), debounce 500ms, batalkan request lama
  useEffect(() => {
    setInstant(null);
    if (img || !note.trim()) return;
    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        const res = await fetch('/api/check', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: note }),
          signal: ctrl.signal,
        });
        const data = await res.json().catch(() => ({}));
        setInstant(data?.ok ? data : null);
      } catch {
        setInstant(null);
      }
    }, 500);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [note, img]);

  const deepCheck = async () => {
    const text = note;
    setDeep({ text, loading: true });
    let result = null;
    try {
      const res = await fetch('/api/check', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, deep: true }),
      });
      result = (await res.json())?.external;
    } catch {}
    setDeep({ text, result: result || { unavailable: true } });
  };

  const load = (f) => {
    if (!f || !f.type || !f.type.startsWith('image/')) {
      setErr('Pilih file gambar yang valid (PNG atau JPG).');
      return;
    }
    setErr('');
    setFileName(f.name || 'screenshot.png');
    const fr = new FileReader();
    fr.onload = () => setImg(fr.result);
    fr.readAsDataURL(f);
  };

  // Dukungan paste screenshot (Ctrl+V / Cmd+V)
  useEffect(() => {
    const onPaste = (e) => {
      // Prioritaskan file langsung dari clipboard
      if (e.clipboardData?.files?.length > 0) {
        const f = e.clipboardData.files[0];
        if (f && f.type.startsWith('image/')) {
          e.preventDefault();
          load(f);
          return;
        }
      }
      // Periksa items clipboard jika berupa blob gambar
      if (e.clipboardData?.items) {
        for (const item of e.clipboardData.items) {
          if (item.type.startsWith('image/')) {
            const f = item.getAsFile();
            if (f) {
              e.preventDefault();
              load(f);
              return;
            }
          }
        }
      }
    };

    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);

  const analyze = async () => {
    if (!img && !note.trim()) return;

    setErr('');
    // Hapus data lama dulu, supaya /hasil tidak menampilkan screenshot lama jika simpan gagal
    try {
      sessionStorage.removeItem('cl_img');
      sessionStorage.removeItem('cl_result');
    } catch {}
    if (img) {
      const copy = await previewCopy(img);
      try {
        if (copy) sessionStorage.setItem('cl_img', copy);
      } catch {}
    }

    setStep(0);
    const startTime = Date.now();
    const t1 = setTimeout(() => setStep(1), 600);
    const t2 = setTimeout(() => setStep(2), 1200);

    let success = false;
    let errorMessage = '';

    try {
      // Kalau sudah login, kirim token supaya scan masuk riwayat
      const { data: auth } = (await supabaseBrowser()?.auth.getSession()) || {};
      const token = auth?.session?.access_token;
      const res = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify(
          img ? { image: img, note, fileName } : { text: note, fileName: 'teks-tempel.txt' }
        ),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.ok && data?.result) {
        sessionStorage.setItem('cl_result', JSON.stringify(data.result));
        success = true;
      } else {
        errorMessage =
          data?.error || 'Layanan AI Gemini gagal menganalisis bukti. Silakan coba lagi.';
      }
    } catch (err) {
      errorMessage =
        'Koneksi ke server analisis gagal. Pastikan internet aktif dan coba lagi.';
    } finally {
      const elapsed = Date.now() - startTime;
      const remainingWait = success ? Math.max(0, 1400 - elapsed) : 0;
      setTimeout(() => {
        clearTimeout(t1);
        clearTimeout(t2);
        if (success) {
          router.push('/hasil');
        } else {
          setStep(-1);
          setErr(errorMessage);
        }
      }, remainingWait);
    }
  };

  const pick = (e) => {
    e.stopPropagation();
    input.current?.click();
  };

  return (
    <>
      <div
        className={`drop ${over ? 'over' : ''}`}
        onClick={() => !img && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragEnter={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(true);
        }}
        onDragLeave={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOver(false);
          const f = e.dataTransfer?.files?.[0];
          if (f) load(f);
        }}
      >
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) load(f);
          }}
        />

        {img ? (
          <>
            <img src={img} alt="Pratinjau screenshot" className="prev" />
            <button
              type="button"
              className="btn k"
              onClick={(e) => {
                e.stopPropagation();
                setImg(null);
                setFileName('');
                if (input.current) input.current.value = '';
              }}
            >
              Ganti gambar
            </button>
          </>
        ) : (
          <>
            <div className="h2" style={{ margin: 0 }}>
              Tarik screenshot ke sini
            </div>
            <button type="button" className="btn l" onClick={pick}>
              Pilih Screenshot
            </button>
            <div className="mu sm">
              atau tempel dengan Ctrl+V ·{' '}
              <Link
                href="/hasil"
                onClick={(e) => e.stopPropagation()}
                style={{ color: 'var(--blue)', fontWeight: 600 }}
              >
                Lihat contoh hasil
              </Link>
            </div>
          </>
        )}
      </div>

      {err && (
        <p className="err" role="alert">
          {err}
        </p>
      )}

      <div style={{ marginTop: 20 }}>
        <label className="lbl" htmlFor="cat">
          {img ? 'Catatan tambahan (opsional)' : 'Atau tempel teks chat, nomor, rekening, atau link'}
        </label>
        <textarea
          id="cat"
          className="in"
          rows={withNote ? 4 : 2}
          maxLength={5000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder="Contoh: dikirim lewat WhatsApp 08211758183, diminta transfer Mandiri 883056365"
        />
      </div>

      {!img && instant && (
        <div className="card" style={{ marginTop: 12, padding: 16 }} aria-live="polite">
          {instant.hits.map((h, i) => (
            <div key={`hit-${i}`} className="sm" style={{ marginBottom: 6 }}>
              <span className={`tag ${h.confirmed ? 'r' : 'w2'}`}>
                {h.confirmed ? 'Tercatat' : 'Pernah muncul'}
              </span>{' '}
              {h.value} · {h.confirmed ? `${h.reports} laporan (${h.status})` : 'belum diverifikasi'}
            </div>
          ))}
          {instant.near.map((h, i) => (
            <div key={`near-${i}`} className="sm" style={{ marginBottom: 6 }}>
              <span className="tag w2">Mirip</span> {h.value} mirip dengan nomor yang dilaporkan, bukan catatan pasti
            </div>
          ))}
          {instant.flags?.length > 0 && (
            <div className="sm" style={{ marginBottom: 6 }}>
              {`Sumber eksternal: ${instant.flags.reduce((a, f) => a + f.fraudTags, 0)} label berindikasi ${[...new Set(instant.flags.flatMap((f) => f.categories))].join(', ')}. Belum diverifikasi.`}
            </div>
          )}
          {instant.hits.length === 0 && instant.near.length === 0 && !instant.flags?.length && (
            <div className="mu sm">Belum tercatat bukan berarti aman. Tetap verifikasi lewat kanal resmi.</div>
          )}
          {instant.canDeep && deep?.text !== note && (
            <button type="button" className="btn l full" style={{ marginTop: 10 }} onClick={deepCheck}>
              Cek reputasi nomor
            </button>
          )}
          {deep?.text === note && (
            <div className="sm" style={{ marginTop: 10 }}>
              {deep.loading
                ? 'Memeriksa reputasi nomor…'
                : deep.result.unavailable
                  ? 'Reputasi nomor tidak bisa dicek saat ini.'
                  : deep.result.fraudTags > 0
                    ? `Sumber eksternal: ${deep.result.fraudTags} label berindikasi ${(deep.result.categories || []).join(', ')}. Belum diverifikasi.`
                    : 'Sumber eksternal: tidak ada label penipuan. Bukan jaminan aman.'}
            </div>
          )}
        </div>
      )}

      {(img || note.trim()) && (
        <button type="button" className="btn l full" onClick={analyze}>
          Analisis Sekarang
        </button>
      )}

      {step >= 0 && (
        <div className="ov" role="dialog" aria-label="Sedang menganalisis">
          <div className="card ovc">
            <div className="spin" />
            <h3 style={{ fontSize: 20 }}>Menganalisis dengan AI…</h3>
            {STEPS.map((s, i) => (
              <div
                key={s}
                className={`stp ${i < step ? 'done' : ''} ${i === step ? 'on' : ''}`}
              >
                <span className="nm">{i < step ? '✓' : i + 1}</span>
                {s}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
