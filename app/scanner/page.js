import UploadBox from '../../components/UploadBox';

export const metadata = { title: 'Scan loker — CekLoker.ai' };

const CHECKS = [
  ['Gaji atau komisi yang ', 'nggak masuk akal', ' untuk kerjaan ringan'],
  ['Permintaan ', 'deposit atau top up', ', apalagi berjenjang'],
  ['Rekening tujuan ', 'atas nama pribadi', ', bukan perusahaan'],
  ['Permintaan ', 'foto KTP dan selfie', ' sebelum ada kontrak'],
  ['Nomor dan rekening yang ', 'pernah dilaporkan', ' korban lain'],
];

export default function Scanner() {
  return (
    <section className="w sec">
      <h1 className="ttl">Periksa loker yang mencurigakan</h1>
      <p className="lead">Unggah screenshot atau tempel teks chatnya. Kami baca isinya, lalu beri skor risiko beserta alasannya.</p>
      <div className="split">
        <div className="card"><UploadBox withNote /></div>
        <div className="card tint">
          <h2 className="h2">Yang kami cari</h2>
          <ul className="flags">
            {CHECKS.map(([a, b, c]) => (<li key={b}>{a}<mark className="hl">{b}</mark>{c}</li>))}
          </ul>
        </div>
      </div>
    </section>
  );
}
