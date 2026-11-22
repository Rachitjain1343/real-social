import { fmtNum } from '../constants.jsx';

// The visual proof on a post: a trend line, a streak of check-ins, or milestones.
export default function Viz({ id, v }) {
  if (!v) return null;
  if (v.kind === 'dots') {
    return (
      <div className="viz">
        <div className="viz-top"><span className="gain">{v.done}/{v.total}<small>{v.label}</small></span><span className="eyebrow">Streak</span></div>
        <div className="dots">{Array.from({ length: v.total }, (_, i) => (
          <i key={i} style={i < v.done ? undefined : { background: 'var(--sunk)', color: 'var(--muted)' }}>{i < v.done ? '✓' : ''}</i>
        ))}</div>
      </div>
    );
  }
  if (v.kind === 'steps') {
    return (
      <div className="viz">
        <div className="viz-top"><span className="gain">{v.steps.length}<small>steps to get here</small></span><span className="eyebrow">Milestones</span></div>
        <div className="timeline">{v.steps.map((s, i) => <div key={i}>{s}</div>)}</div>
      </div>
    );
  }
  const s = v.s || [];
  if (s.length < 2) return null;
  const W = 300, H = 64, pad = 6;
  const min = Math.min(...s), max = Math.max(...s);
  const X = i => pad + (i * (W - pad * 2)) / (s.length - 1);
  const Y = n => H - pad - ((n - min) / (max - min || 1)) * (H - pad * 2);
  const pts = s.map((n, i) => [X(i), Y(n)]);
  let d = `M${pts[0][0].toFixed(1)},${pts[0][1].toFixed(1)}`;
  for (let i = 1; i < pts.length; i++) {
    const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], cx = (x0 + x1) / 2;
    d += ` C${cx.toFixed(1)},${y0.toFixed(1)} ${cx.toFixed(1)},${y1.toFixed(1)} ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }
  const area = `${d} L${X(s.length - 1).toFixed(1)},${H} L${X(0).toFixed(1)},${H} Z`;
  const first = s[0], last = s[s.length - 1];
  const gain = first > 0 ? `${last >= first ? '+' : ''}${Math.round(((last - first) / first) * 100)}%` : `+${fmtNum(last)}`;
  const gid = `g${id}`;
  const [ex, ey] = pts[pts.length - 1];
  const x = v.x || ['Start', 'Now'];
  return (
    <div className="viz">
      <div className="viz-top"><span className="gain">{gain}<small>{fmtNum(first)} → {fmtNum(last)} {v.unit}</small></span><span className="eyebrow">Trend</span></div>
      <svg viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs><linearGradient id={gid} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--d)" stopOpacity="0.28" /><stop offset="1" stopColor="var(--d)" stopOpacity="0" /></linearGradient></defs>
        {[0.33, 0.66].map(f => <line key={f} x1="0" x2={W} y1={(H * f).toFixed(1)} y2={(H * f).toFixed(1)} stroke="var(--line)" strokeDasharray="2 4" />)}
        <path d={area} fill={`url(#${gid})`} />
        <path className="line" d={d} fill="none" stroke="var(--d)" strokeWidth="2.5" strokeLinecap="round" pathLength="1" />
        <circle cx={ex.toFixed(1)} cy={ey.toFixed(1)} r="9" fill="var(--d)" fillOpacity="0.18" />
        <circle cx={ex.toFixed(1)} cy={ey.toFixed(1)} r="4.5" fill="var(--d)" stroke="var(--surface)" strokeWidth="2" />
      </svg>
      <div className="axis"><span>{x[0]}</span><span>{x[1]}</span></div>
    </div>
  );
}
