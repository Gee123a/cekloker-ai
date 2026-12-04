import './globals.css';
import Nav from '../components/Nav';
import SwRegister from '../components/SwRegister';

export const metadata = {
  title: 'CekLoker.ai — Cek apakah loker ini penipuan',
  description: 'Upload screenshot chat atau poster loker, AI memeriksa dan memberi skor risiko penipuan.',
};

export default function RootLayout({ children }) {
  return (
    <html lang="id">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,500..800&family=Atkinson+Hyperlegible+Next:ital,wght@0,400;0,700;1,400&family=Atkinson+Hyperlegible+Mono:wght@400;600&family=Kalam:wght@700&display=swap" rel="stylesheet" />
      </head>
      <body>
        <SwRegister />
        <Nav />
        <main>{children}</main>
        <footer className="ft">
          <div className="w">
            <b>CekLoker.ai</b>
            <span>Hasil pemeriksaan adalah indikasi risiko, bukan putusan hukum. Korban bisa lapor ke cekrekening.id atau patrolisiber.id.</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
