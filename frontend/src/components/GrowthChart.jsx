import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../api.js';
import { DOMAINS, DOMAIN_KEYS } from '../constants.jsx';

// Stacked column chart of a person's growth (points) per day, week or month,
// one colour per domain. Plain SVG: columns <= 24px, 2px gaps between stacked
// parts, rounded tops, hover/focus tooltip and a table view.

const PERIODS = [
  { key: 'day', label: 'Day', note: 'last 14 days' },
  { key: 'week', label: 'Week', note: 'last 12 weeks' },
  { key: 'month', label: 'Month', note: 'last 12 months' },
];
const H = 180;              // plot height in px
const PAD = { top: 10, right: 4, bottom: 26, left: 34 };
const GAP = 2;              // surface gap between stacked parts
const R = 4;                // rounded data-end

const fmt = n => n.toLocaleString('en-IN');
const asDate = s => new Date(`${s}T00:00:00`);
function label(period, start, i, all) {
  const d = asDate(start);
  if (period === 'day') return d.toLocaleDateString('en-IN', { day: 'numeric' });
  if (period === 'week') return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const m = d.toLocaleDateString('en-IN', { month: 'short' });
  return i === 0 || d.getMonth() === 0 ? `${m} '${String(d.getFullYear()).slice(2)}` : m;
}
function longLabel(period, start) {
  const d = asDate(start);
  if (period === 'day') return d.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  if (period === 'week') return `Week of ${d.toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}`;
  return d.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
}
function niceMax(v) {
  if (v <= 0) return 40;
  const step = [40, 80, 120, 200, 400, 800, 1200, 2000, 4000].find(s => v <= s * 4) || Math.ceil(v / 4 / 1000) * 1000;
  return Math.ceil(v / step) * step;
}
// Rectangle with only the top corners rounded (square at the baseline)
function topRounded(x, y, w, h, r) {
  const rr = Math.min(r, h, w / 2);
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`;
}

export default function GrowthChart({ username }) {
  const [period, setPeriod] = useState('week');
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [active, setActive] = useState(null);
  const box = useRef(null);
  const [width, setWidth] = useState(600);

  useEffect(() => {
    let alive = true;
    setErr(''); setActive(null);
    api(`/users/${username}/growth/?period=${period}`)
      .then(d => alive && setData(d))
      .catch(e => alive && setErr(e.message));
    return () => { alive = false; };
  }, [username, period]);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(240, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const buckets = data?.period === period ? data.buckets : [];
  const totals = Object.fromEntries(DOMAIN_KEYS.map(k => [k, buckets.reduce((s, b) => s + b[k], 0)]));
  const grand = DOMAIN_KEYS.reduce((s, k) => s + totals[k], 0);
  const max = niceMax(Math.max(0, ...buckets.map(b => DOMAIN_KEYS.reduce((s, k) => s + b[k], 0))));
  const ticks = [0, max / 4, max / 2, (3 * max) / 4, max];

  const plotW = width - PAD.left - PAD.right;
  const band = buckets.length ? plotW / buckets.length : plotW;
  const barW = Math.min(24, Math.max(6, band * 0.62));
  const y = v => PAD.top + H - (v / max) * H;
  const every = band < 30 ? 2 : 1; // thin out x labels when tight
  const note = PERIODS.find(p => p.key === period).note;
  const act = active != null ? buckets[active] : null;

  return (
    <section className="gc" aria-label="Growth chart">
      <div className="gc-head">
        <div role="group" aria-label="Time period" className="gc-periods">
          {PERIODS.map(p => <button key={p.key} type="button" aria-pressed={period === p.key} onClick={() => setPeriod(p.key)}>{p.label}</button>)}
        </div>
        <span className="gc-note">Points, {note} · 40 per entry</span>
      </div>

      <ul className="gc-legend" aria-label="Legend">
        {DOMAIN_KEYS.map(k => (
          <li key={k}><i style={{ background: `var(--chart-${k})` }} />{DOMAINS[k].name} <b>{fmt(totals[k])}</b></li>
        ))}
      </ul>

      <div className="gc-plot" ref={box} onMouseLeave={() => setActive(null)}>
        {err && <p className="empty">{err}</p>}
        {!err && (
          <svg width={width} height={PAD.top + H + PAD.bottom} role="img"
            aria-label={`Stacked columns of ${DOMAIN_KEYS.map(k => DOMAINS[k].name).join(', ')} points per ${period}, ${note}. ${fmt(grand)} points in total.`}>
            {ticks.map(t => (
              <g key={t}>
                <line className="gc-grid" x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} />
                <text className="gc-tick" x={PAD.left - 6} y={y(t)} dy="0.32em" textAnchor="end">{fmt(t)}</text>
              </g>
            ))}
            {buckets.map((b, i) => {
              const x = PAD.left + band * i + (band - barW) / 2;
              const parts = DOMAIN_KEYS.filter(k => b[k] > 0);
              let acc = 0;
              const total = parts.reduce((s, k) => s + b[k], 0);
              return (
                <g key={b.start} className={`gc-col${active === i ? ' on' : ''}`} tabIndex={0}
                  aria-label={`${longLabel(period, b.start)}: ${fmt(total)} points. ${DOMAIN_KEYS.map(k => `${DOMAINS[k].name} ${fmt(b[k])}`).join(', ')}.`}
                  onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)} onBlur={() => setActive(null)}>
                  <rect className="gc-hit" x={PAD.left + band * i} y={PAD.top} width={band} height={H} />
                  {parts.map((k, j) => {
                    const y0 = y(acc), y1 = y(acc + b[k]);
                    acc += b[k];
                    const top = j === parts.length - 1;
                    const h = Math.max(1, y0 - y1 - (top ? 0 : GAP));
                    const yy = y0 - h;
                    return top
                      ? <path key={k} d={topRounded(x, yy, barW, h, R)} fill={`var(--chart-${k})`} />
                      : <rect key={k} x={x} y={yy} width={barW} height={h} fill={`var(--chart-${k})`} />;
                  })}
                  {i % every === 0 && (
                    <text className="gc-x" x={PAD.left + band * i + band / 2} y={PAD.top + H + 18} textAnchor="middle">{label(period, b.start, i, buckets)}</text>
                  )}
                </g>
              );
            })}
            <line className="gc-base" x1={PAD.left} x2={width - PAD.right} y1={y(0)} y2={y(0)} />
          </svg>
        )}
        {act && (
          <div className="gc-tip" role="status"
            style={{ left: Math.min(Math.max(PAD.left + band * active + band / 2, 80), width - 80) }}>
            <b>{fmt(DOMAIN_KEYS.reduce((s, k) => s + act[k], 0))} pts</b>
            <span className="gc-tip-when">{longLabel(period, act.start)}</span>
            {DOMAIN_KEYS.map(k => (
              <span key={k} className="gc-tip-row"><i style={{ background: `var(--chart-${k})` }} /><b>{fmt(act[k])}</b> {DOMAINS[k].name}</span>
            ))}
          </div>
        )}
        {data && !err && grand === 0 && <p className="gc-empty">No entries in the {note} yet.</p>}
      </div>

      <details className="gc-table">
        <summary>Show as table</summary>
        <table>
          <thead><tr><th scope="col">{period === 'day' ? 'Day' : period === 'week' ? 'Week of' : 'Month'}</th>{DOMAIN_KEYS.map(k => <th key={k} scope="col">{DOMAINS[k].name}</th>)}<th scope="col">Total</th></tr></thead>
          <tbody>
            {buckets.map(b => (
              <tr key={b.start}><th scope="row">{longLabel(period, b.start)}</th>{DOMAIN_KEYS.map(k => <td key={k}>{fmt(b[k])}</td>)}<td>{fmt(DOMAIN_KEYS.reduce((s, k) => s + b[k], 0))}</td></tr>
            ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
