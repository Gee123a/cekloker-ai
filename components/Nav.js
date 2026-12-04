'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [['/', 'Beranda'], ['/radar', 'Radar Blacklist'], ['/lapor', 'Lapor Kasus'], ['/riwayat', 'Riwayat'], ['/darurat', 'Darurat']];

export default function Nav() {
  const path = usePathname();
  const active = (h) => (h === '/' ? path === '/' : path?.startsWith(h));
  return (
    <header className="nav">
      <div className="w">
        <Link href="/" className="wm" aria-label="CekLoker.ai, ke beranda">
          <mark>Cek</mark>Loker<small>.ai</small>
        </Link>
        <nav className="nl" aria-label="Menu utama">
          {LINKS.map(([h, t]) => (
            <Link key={h} href={h} className={active(h) ? 'on' : ''} aria-current={active(h) ? 'page' : undefined}>{t}</Link>
          ))}
        </nav>
        <Link href="/scanner" className="btn">Scan loker</Link>
      </div>
    </header>
  );
}
