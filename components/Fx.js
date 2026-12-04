'use client';
import { useEffect, useRef, useState } from 'react';

// Dulu animasi muncul saat scroll; sekarang tampil langsung (gerak hanya di momen penting)
export function Reveal({ children, className = '' }) {
  return <div className={className}>{children}</div>;
}

// Angka naik dari 0
export function CountUp({ to, ms = 1400, suffix = '' }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let start, raf;
    const tick = (t) => {
      start = start ?? t;
      const k = Math.min((t - start) / ms, 1);
      setV(Math.round(to * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  return <>{v}{suffix}</>;
}

// Bar skor yang terisi animasi
export function Bar({ value, tone = 'r' }) {
  const [w, setW] = useState(0);
  useEffect(() => { const t = setTimeout(() => setW(value), 150); return () => clearTimeout(t); }, [value]);
  return <div className={`bar ${tone}`}><i style={{ width: `${w}%` }} /></div>;
}
