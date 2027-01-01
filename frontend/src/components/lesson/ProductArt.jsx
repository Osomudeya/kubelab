/** Small drawings of what the shop sells. */
const Latte = () => (
  <>
    <ellipse cx="30" cy="56" rx="25" ry="4.5" fill="#d9c3a3" />
    <ellipse cx="30" cy="54.5" rx="25" ry="4.5" fill="#f4e7d3" />
    <path d="M47 29h4.5a7.5 7.5 0 0 1 0 15H45" fill="none" stroke="#e3d2b8" strokeWidth="4.5" strokeLinecap="round" />
    <path d="M11 24h38v13c0 10-7 17-15 17h-8c-8 0-15-7-15-17z" fill="#fffaf2" />
    <path d="M36 54c8-1 13-8 13-17V24h-7v13c0 8-2 14-6 17z" fill="#eadbc4" />
    <ellipse cx="30" cy="24" rx="19" ry="6" fill="#fffaf2" />
    <ellipse cx="30" cy="24.5" rx="16.5" ry="4.8" fill="#a8703c" />
    <path d="M30 28.2c-5-1.6-8-3.1-6.6-5 1.3-1.5 5-1.1 6.6.5 1.6-1.6 5.3-2 6.6-.5 1.4 1.9-1.6 3.4-6.6 5z" fill="#fbeeda" />
  </>
);
const Croissant = () => (
  <>
    <ellipse cx="32" cy="53" rx="25" ry="3.5" fill="#d9c3a3" />
    <path d="M6 46c-1-8 3-15 9-19l7 15c-5 1-8 4-10 8-3 1-5-1-6-4z" fill="#b96f24" />
    <path d="M58 46c1-8-3-15-9-19l-7 15c5 1 8 4 10 8 3 1 5-1 6-4z" fill="#b96f24" />
    <path d="M14 28c3-5 7-8 12-9l1 21c-3 0-5 1-7 3z" fill="#d68a35" />
    <path d="M50 28c-3-5-7-8-12-9l-1 21c3 0 5 1 7 3z" fill="#d68a35" />
    <path d="M25 19c4-2 10-2 14 0l-1.5 21c-3-1-8-1-11 0z" fill="#eba74e" />
    <path d="M28.5 22c2-1 5-1 7 0M17 30c1.5-3 3.5-5 6-6M47 30c-1.5-3-3.5-5-6-6" fill="none" stroke="#ffd797" strokeWidth="2" strokeLinecap="round" />
  </>
);
const IcedTea = () => (
  <>
    <ellipse cx="32" cy="58" rx="16" ry="3" fill="#d9c3a3" />
    <path d="M36 28 43 4l6-1" fill="none" stroke="#2f7f86" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    <path d="M17 14h30l-4 43H21z" fill="#fff" fillOpacity="0.7" stroke="#d8cdbd" strokeWidth="1.5" />
    <path d="M18.2 22h27.600l-3.3 33.500h-21z" fill="#d9822b" />
    <path d="M18.2 22h27.600l-.6 6H18.800z" fill="#eda04a" />
    <rect x="22" y="25" width="9" height="9" rx="2" transform="rotate(-12 26 29)" fill="#fff" fillOpacity="0.55" />
    <rect x="32" y="31" width="9" height="9" rx="2" transform="rotate(15 36 35)" fill="#fff" fillOpacity="0.45" />
    <rect x="24" y="39" width="8" height="8" rx="2" transform="rotate(8 28 43)" fill="#fff" fillOpacity="0.35" />
    <circle cx="46" cy="15" r="8" fill="#f2c230" /><circle cx="46" cy="15" r="6" fill="#fdeb9a" />
    <path d="M46 9.500v11M40.5 15h11M42 11l8 8M50 11l-8 8" stroke="#f2c230" strokeWidth="1" />
  </>
);
const ART = { Latte, Croissant, 'Iced tea': IcedTea };

export default function ProductArt({ name, steam = false, className = '' }) {
  const Art = ART[name];
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      {steam && name === 'Latte' && ['M22 15c-3-4 3-6 0-11', 'M30 15c-3-4 3-6 0-11', 'M38 15c-3-4 3-6 0-11'].map((d, i) => (
        <path key={d} d={d} fill="none" stroke="#cbb89b" strokeWidth="2" strokeLinecap="round" className="steam" style={{ animationDelay: `${i * 250}ms` }} />
      ))}
      <Art />
    </svg>
  );
}
