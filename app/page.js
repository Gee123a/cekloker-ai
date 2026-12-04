import Link from 'next/link';
import UploadBox from '../components/UploadBox';
import { Circled } from '../components/Ink';

const STEPS = [
  ['Unggah bukti', 'Screenshot chat WhatsApp, Telegram, atau poster loker. Bisa juga tempel teksnya.'],
  ['Kami tandai', 'Kalimat yang mencurigakan ditandai, nomor dan rekening dicocokkan dengan laporan korban.'],
  ['Baca hasilnya', 'Skor risiko, alasan di baliknya, dan apa yang sebaiknya kamu lakukan.'],
];

// [modus, sebelum, bagian yang ditandai, sesudah]
const MODUS = [
  ['Tugas review e-commerce', 'Tugas 1–3 sudah selesai kak. Untuk tugas berikutnya ', 'wajib top up Rp 150.000', ' dulu, nanti dikembalikan plus komisi.'],
  ['Like video & deposit', 'Komisi Rp 10.000 per like sudah masuk ya. Mau ', 'naik level VIP? Deposit Rp 300.000', ' saja.'],
  ['APK surat panggilan', 'Selamat, Anda lolos seleksi. ', 'Silakan unduh Surat_Panggilan.apk', ' untuk jadwal wawancara.'],
  ['Admin berkedok pinjol', 'Untuk proses kontrak, ', 'kirim foto KTP dan selfie pegang KTP', ' ke admin HRD ya.'],
  ['Loker BUMN & tiket travel', 'Peserta tes wajib ', 'transfer biaya akomodasi Rp 1.250.000', ' ke travel rekanan perusahaan.'],
  ['Call center luar negeri', 'Kerja admin di Kamboja, ', 'gaji Rp 15 juta, tiket ditanggung', ', berangkat minggu depan tanpa tes.'],
];

export default function Home() {
  return (
    <>
      <section className="w hero-sec">
        <div className="hero-grid">
          <div>
            <h1 className="hero">Cek dulu sebelum transfer.</h1>
            <p className="lead">
              Unggah screenshot chat atau poster lowongan. Kami tandai kalimat yang mencurigakan, cocokkan nomor dan rekening dengan laporan korban, lalu beri skor risikonya.
            </p>
            <div className="card up"><UploadBox /></div>
            <p className="sos-line">
              Sudah terlanjur transfer atau kirim KTP? <Link href="/darurat" className="lnk">Buka langkah darurat</Link>
            </p>
          </div>

          <figure className="specimen" aria-label="Contoh pemeriksaan chat lowongan">
            <figcaption className="spec-cap">Contoh: chat dari nomor yang tidak kamu kenal</figcaption>
            <div className="msgs sweep">
              <div className="msg">
                <p className="bub2">Halo kak, ada kerja online gaji <mark className="hl" style={{ '--d': '.4s' }}>Rp 500rb/hari</mark></p>
                <span className="note">gaji segini buat like video? nggak wajar</span>
              </div>
              <div className="msg">
                <p className="bub2">Cukup like video YouTube, <mark className="hl" style={{ '--d': '.9s' }}>tanpa pengalaman</mark></p>
                <span />
              </div>
              <div className="msg">
                <p className="bub2">Untuk lanjut, silakan <mark className="hl" style={{ '--d': '1.4s' }}>transfer deposit Rp 200.000</mark> ke rekening a.n. pribadi</p>
                <span className="note">minta uang di depan</span>
              </div>
            </div>
            <div className="verdict">
              <Circled><span className="score">87%</span></Circled>
              <div>
                <span className="stamp">Risiko tinggi</span>
                <p className="mu sm">3 tanda bahaya, rekeningnya pernah dilaporkan</p>
              </div>
            </div>
          </figure>
        </div>
      </section>

      <section className="w block">
        <h2 className="sec-t">Cara kerjanya</h2>
        <ol className="steps">
          {STEPS.map(([t, d], i) => (
            <li key={t}>
              <span className="step-n">{i + 1}</span>
              <h3>{t}</h3>
              <p className="mu">{d}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="w block">
        <h2 className="sec-t">Kalimat yang sering dipakai penipu</h2>
        <p className="lead" style={{ marginBottom: 0 }}>Kalau chat yang kamu terima mirip salah satu ini, berhenti dulu dan cek.</p>
        <ul className="modus">
          {MODUS.map(([t, pre, hl, post]) => (
            <li key={t}>
              <h3>{t}</h3>
              <blockquote>“{pre}<mark className="hl">{hl}</mark>{post}”</blockquote>
            </li>
          ))}
        </ul>
      </section>

      <section className="w block-last">
        <div className="sos">
          <div>
            <h2 className="h2">Sudah terlanjur transfer atau kirim data?</h2>
            <p>Makin cepat kamu hubungi bank dan OJK, makin besar peluang dananya bisa diblokir.</p>
          </div>
          <Link href="/darurat" className="btn r l">Buka langkah darurat</Link>
        </div>
      </section>
    </>
  );
}
