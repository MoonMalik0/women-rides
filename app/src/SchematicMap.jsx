// Drawn fallback map, used only if the real map cannot start (no WebGL or no internet).
// The real app swaps this for MapLibre + OpenStreetMap tiles (see PLAN.md).
import { useMemo } from 'react';
import { PLACES } from '@core/places.js';

const LAT0 = Math.max(...PLACES.map((p) => p.lat)) + 0.02;
const LNG0 = Math.min(...PLACES.map((p) => p.lng)) - 0.02;
const KX = 111.32 * Math.cos((LAT0 * Math.PI) / 180);
const KY = 110.57;
const S = 100; // 1 km = 100 units
const proj = (p) => [(p.lng - LNG0) * KX * S, (LAT0 - p.lat) * KY * S];
const W = (Math.max(...PLACES.map((p) => p.lng)) + 0.02 - LNG0) * KX * S;
const H = (LAT0 - (Math.min(...PLACES.map((p) => p.lat)) - 0.02)) * KY * S;

// Deterministic "streets": a loose grid plus a few main roads and the canal.
function useBackground() {
  return useMemo(() => {
    const roads = [];
    for (let x = 0; x < W; x += 140) roads.push(`M${x + ((x * 7) % 40)} 0 L${x - 30} ${H}`);
    for (let y = 0; y < H; y += 120) roads.push(`M0 ${y} L${W} ${y + ((y * 13) % 60) - 30}`);
    const main = [
      `M0 ${H * 0.18} C ${W * 0.3} ${H * 0.3}, ${W * 0.6} ${H * 0.2}, ${W} ${H * 0.35}`,
      `M${W * 0.15} ${H} C ${W * 0.35} ${H * 0.6}, ${W * 0.45} ${H * 0.4}, ${W * 0.7} 0`,
      `M${W * 0.55} ${H} L ${W * 0.62} 0`,
    ];
    const canal = `M${W * 0.05} ${H * 0.95} C ${W * 0.3} ${H * 0.75}, ${W * 0.5} ${H * 0.55}, ${W * 0.95} ${H * 0.05}`;
    const blocks = [];
    for (let i = 0; i < 70; i++) {
      const x = (i * 337) % W, y = (i * 211) % H;
      blocks.push({ x, y, w: 50 + ((i * 17) % 60), h: 40 + ((i * 29) % 50) });
    }
    return { roads, main, canal, blocks };
  }, []);
}

const PIN = {
  pickup: { fill: 'var(--ok)', ring: 'var(--ok-soft)' },
  dropoff: { fill: 'var(--accent)', ring: 'color-mix(in oklab, var(--accent) 25%, transparent)' },
};

export function SchematicMap({ points = [], route, approach, height = 200, className = '', label = 'Map', fit = 'points', note = true }) {
  const bg = useBackground();
  const pts = points.filter((p) => p.at);
  const view = useMemo(() => {
    if (fit === 'city' || pts.length === 0) return [0, 0, W, H];
    const xy = pts.map((p) => proj(p.at));
    let [x0, y0, x1, y1] = [Math.min(...xy.map((a) => a[0])), Math.min(...xy.map((a) => a[1])), Math.max(...xy.map((a) => a[0])), Math.max(...xy.map((a) => a[1]))];
    const minSpan = 260;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    let w = Math.max(minSpan, (x1 - x0) * 1.5 + 120), h = Math.max(minSpan * 0.6, (y1 - y0) * 1.5 + 120);
    const aspect = 2.0; // width / height of the box on screen (roughly)
    if (w / h > aspect) h = w / aspect; else w = h * aspect;
    x0 = cx - w / 2; y0 = cy - h / 2;
    return [x0, y0, w, h];
  }, [JSON.stringify(pts.map((p) => p.at)), fit]); // eslint-disable-line react-hooks/exhaustive-deps
  const r = view[2] / 60; // marker size relative to zoom

  const curve = (a, b) => {
    const [ax, ay] = proj(a), [bx, by] = proj(b);
    const mx = (ax + bx) / 2 - (by - ay) * 0.15, my = (ay + by) / 2 + (bx - ax) * 0.15;
    return `M${ax} ${ay} Q${mx} ${my} ${bx} ${by}`;
  };

  return (
    <div className={`map ${className}`} style={{ height }} role="img" aria-label={label}>
      <svg viewBox={view.join(' ')} preserveAspectRatio="xMidYMid slice">
        <rect x={-W} y={-H} width={W * 3} height={H * 3} fill="var(--map-bg)" />
        {bg.blocks.map((b, i) => <rect key={i} x={b.x} y={b.y} width={b.w} height={b.h} rx="8" fill="var(--map-block)" />)}
        <path d={bg.canal} stroke="var(--map-water)" strokeWidth="26" fill="none" strokeLinecap="round" />
        <g stroke="var(--map-road)" strokeWidth="9" fill="none" strokeLinecap="round">{bg.roads.map((d, i) => <path key={i} d={d} />)}</g>
        <g stroke="var(--map-road)" strokeWidth="20" fill="none" strokeLinecap="round">{bg.main.map((d, i) => <path key={i} d={d} />)}</g>
        {route && <path d={curve(route[0], route[1])} stroke="var(--brand)" strokeWidth={r * 0.55} fill="none" strokeLinecap="round" strokeDasharray={route[2] === 'live' ? undefined : `${r * 0.9} ${r * 0.8}`} opacity=".9" />}
        {approach && <path d={curve(approach[0], approach[1])} stroke="var(--brand)" strokeWidth={r * 0.35} fill="none" strokeLinecap="round" strokeDasharray={`${r * 0.4} ${r * 0.5}`} opacity=".6" />}
        {pts.map((p, i) => {
          const [x, y] = proj(p.at);
          if (p.kind === 'pickup' || p.kind === 'dropoff') {
            const c = PIN[p.kind];
            return (
              <g key={i}>
                <circle cx={x} cy={y} r={r * 1.5} fill={c.ring} />
                <circle cx={x} cy={y} r={r * 0.75} fill={c.fill} stroke="#fff" strokeWidth={r * 0.3} />
                {p.label && <Label x={x} y={y} r={r} text={p.label} />}
              </g>
            );
          }
          if (p.kind === 'driver' || p.kind === 'car') {
            const big = p.kind === 'driver';
            const s = big ? r * 1.25 : r * 0.8;
            return (
              <g key={i} style={{ transition: 'transform 1s linear' }}>
                {big && <circle cx={x} cy={y} r={s * 2} fill="var(--brand)" opacity=".15"><animate attributeName="r" values={`${s * 1.4};${s * 2.4};${s * 1.4}`} dur="2.4s" repeatCount="indefinite" /></circle>}
                <circle cx={x} cy={y} r={s} fill={big ? 'var(--brand)' : 'var(--brand-2)'} stroke="#fff" strokeWidth={s * 0.18} />
                <rect x={x - s * 0.5} y={y - s * 0.28} width={s} height={s * 0.5} rx={s * 0.16} fill="#fff" />
                <rect x={x - s * 0.3} y={y - s * 0.48} width={s * 0.6} height={s * 0.3} rx={s * 0.1} fill="#fff" />
                {p.label && <Label x={x} y={y} r={r} text={p.label} />}
              </g>
            );
          }
          return <circle key={i} cx={x} cy={y} r={r * 0.6} fill="var(--brand)" />;
        })}
      </svg>
      {note && <span className="map-note">Map preview · real map in the app</span>}
    </div>
  );
}

function Label({ x, y, r, text }) {
  const fs = r * 1.15;
  const w = text.length * fs * 0.56 + r * 1.4;
  return (
    <g>
      <rect x={x + r * 1.6} y={y - fs * 0.85} width={w} height={fs * 1.6} rx={fs * 0.8} fill="var(--surface)" opacity=".95" />
      <text x={x + r * 1.6 + r * 0.7} y={y + fs * 0.35} fontSize={fs} fontWeight="700" fill="var(--ink)">{text}</text>
    </g>
  );
}
