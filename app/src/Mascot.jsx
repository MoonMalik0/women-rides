// "Mimi" (placeholder mascot): a small round car-buddy with a scarf.
// Poses: hero (smile), happy (sparkles), sleepy (closed eyes), worried (soft brows).
// Drawn in SVG so it works offline and in dark mode. Swap for the final brand art later.
export function Mascot({ pose = 'hero', size = 120, className = '', title }) {
  const eyes = {
    hero: <><circle cx="47" cy="58" r="5" /><circle cx="73" cy="58" r="5" /><circle cx="49" cy="56" r="1.6" fill="#fff" /><circle cx="75" cy="56" r="1.6" fill="#fff" /></>,
    happy: <><path d="M41 59 q6 -8 12 0" /><path d="M67 59 q6 -8 12 0" /></>,
    sleepy: <><path d="M41 58 q6 5 12 0" /><path d="M67 58 q6 5 12 0" /></>,
    worried: <><circle cx="47" cy="60" r="4.5" /><circle cx="73" cy="60" r="4.5" /><path d="M40 50 l12 -4" /><path d="M80 50 l-12 -4" /></>,
  }[pose];
  const mouth = {
    hero: <path d="M52 70 q8 7 16 0" />,
    happy: <path d="M50 68 q10 12 20 0 z" fill="#3d1a5c" />,
    sleepy: <path d="M56 71 q4 2 8 0" />,
    worried: <path d="M53 73 q7 -5 14 0" />,
  }[pose];
  return (
    <svg className={`mascot ${className}`} width={size} height={size} viewBox="0 0 120 120" role={title ? 'img' : undefined} aria-label={title} aria-hidden={title ? undefined : true}>
      <ellipse cx="60" cy="108" rx="34" ry="6" fill="#000" opacity=".12" />
      {/* body */}
      <path d="M20 78 q0 -34 22 -44 q18 -8 36 0 q22 10 22 44 v8 q0 8 -8 8 h-64 q-8 0 -8 -8 z" fill="#ff8a7e" />
      <path d="M30 46 q30 -16 60 0 l-4 10 q-26 -10 -52 0 z" fill="#fff" opacity=".55" />
      {/* face window */}
      <rect x="32" y="44" width="56" height="38" rx="18" fill="#fff6f0" />
      <g stroke="#3d1a5c" strokeWidth="3.2" strokeLinecap="round" fill="#3d1a5c">{eyes}</g>
      <g stroke="#3d1a5c" strokeWidth="3" strokeLinecap="round" fill="none">{mouth}</g>
      <circle cx="40" cy="70" r="4" fill="#ff8a7e" opacity=".55" />
      <circle cx="80" cy="70" r="4" fill="#ff8a7e" opacity=".55" />
      {/* scarf */}
      <path d="M26 86 q34 10 68 0 l2 6 q-36 12 -72 0 z" style={{ fill: 'var(--brand)' }} />
      <path d="M86 90 l10 14 l-9 1 l-6 -12 z" style={{ fill: 'var(--brand)' }} opacity=".8" />
      {/* wheels + lights */}
      <circle cx="38" cy="96" r="9" fill="#2b1d38" /><circle cx="38" cy="96" r="3.5" fill="#d9cfe3" />
      <circle cx="82" cy="96" r="9" fill="#2b1d38" /><circle cx="82" cy="96" r="3.5" fill="#d9cfe3" />
      <circle cx="24" cy="80" r="4" fill="#ffe08a" /><circle cx="96" cy="80" r="4" fill="#ffe08a" />
      {pose === 'happy' && <g fill="#ffd34d"><path d="M14 30 l3 7 l7 3 l-7 3 l-3 7 l-3 -7 l-7 -3 l7 -3 z" /><path d="M100 22 l2 5 l5 2 l-5 2 l-2 5 l-2 -5 l-5 -2 l5 -2 z" /></g>}
      {pose === 'sleepy' && <text x="88" y="34" fontSize="16" fontWeight="800" style={{ fill: 'var(--brand-text)' }}>z</text>}
    </svg>
  );
}
