import { DOMAINS } from '../constants.jsx';

// Balance triangle: three axes, value scaled 0..max
export default function Triangle({ vals, size = 240 }) {
  const cx = size / 2, cy = size / 2 + 8, R = size / 2 - 30;
  const keys = ['academic', 'social', 'physical'];
  const ang = [-90, 30, 150].map(a => (a * Math.PI) / 180);
  const max = Math.max(...keys.map(k => vals[k] || 0), 1);
  const pt = (i, f) => [cx + Math.cos(ang[i]) * R * f, cy + Math.sin(ang[i]) * R * f];
  const ring = f => keys.map((_, i) => pt(i, f).map(n => n.toFixed(1)).join(',')).join(' ');
  const shape = keys.map((k, i) => pt(i, (vals[k] || 0) / max).map(n => n.toFixed(1)).join(',')).join(' ');
  return (
    <svg viewBox={`0 0 ${size} ${size}`} width="100%" role="img" aria-label={`Growth balance: ${keys.map(k => `${DOMAINS[k].name} ${vals[k] || 0}`).join(', ')}`}>
      <polygon points={ring(1)} fill="var(--sunk)" stroke="var(--line)" />
      <polygon points={ring(0.5)} fill="none" stroke="var(--line)" strokeDasharray="3 3" />
      {keys.map((_, i) => { const [x, y] = pt(i, 1); return <line key={i} x1={cx} y1={cy} x2={x.toFixed(1)} y2={y.toFixed(1)} stroke="var(--line)" />; })}
      <polygon points={shape} fill="var(--ink)" fillOpacity="0.08" stroke="var(--ink)" strokeWidth="1.5" strokeLinejoin="round" />
      {keys.map((k, i) => { const [x, y] = pt(i, (vals[k] || 0) / max); return <circle key={k} cx={x.toFixed(1)} cy={y.toFixed(1)} r="4" fill={`var(--${k})`} />; })}
      {keys.map((k, i) => {
        const [x, y] = pt(i, 1);
        const dy = i === 0 ? -10 : 18, anchor = i === 0 ? 'middle' : i === 1 ? 'end' : 'start', dx = i === 1 ? 10 : i === 2 ? -10 : 0;
        return <text key={k} x={(x + dx).toFixed(1)} y={(y + dy).toFixed(1)} textAnchor={anchor} fontSize="11" fontWeight="600" fill={`var(--${k})`}>{DOMAINS[k].name} {vals[k] || 0}</text>;
      })}
    </svg>
  );
}
