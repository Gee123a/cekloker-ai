// Coretan pena: lingkaran tangan yang tergambar sekali saat muncul
export function Circled({ children, className = '' }) {
  return (
    <span className={`circled ${className}`}>
      {children}
      <svg viewBox="0 0 220 110" preserveAspectRatio="none" aria-hidden="true">
        <path pathLength="1" vectorEffect="non-scaling-stroke" d="M58 14C112 1 196 9 210 48c12 36-58 56-118 54C40 100 6 82 10 52 14 24 52 10 96 8" />
      </svg>
    </span>
  );
}
