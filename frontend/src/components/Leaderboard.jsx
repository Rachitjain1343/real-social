import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { DOMAINS } from '../constants.jsx';
import Avatar from './Avatar.jsx';

const PLACE = { 1: '1st', 2: '2nd', 3: '3rd' };

// Second slide of the Home banner: today's top 3 growers, refreshed every minute.
// `version` changes after you post, so your own new entry shows up straight away.
export default function LeaderboardSlide({ version, onPost }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    let alive = true;
    const load = () => api('/leaderboard/today/').then(d => alive && setData(d)).catch(() => {});
    load();
    const timer = setInterval(() => { if (!document.hidden) load(); }, 60000);
    return () => { alive = false; clearInterval(timer); };
  }, [version]);

  const top = data?.top || [];
  const spots = [1, 2, 3].map(rank => top.find(t => t.rank === rank) || { rank, empty: true });
  const me = data?.me;

  return (
    <div className="hero lb">
      <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
      <span className="eyebrow live">Today's leaderboard · live</span>
      <h2 className="lb-title">Most growth <em>today</em>.</h2>

      <ol className="podium" aria-label="Top 3 today">
        {spots.map(s => (
          <li key={s.rank} className={`spot r${s.rank}${s.empty ? ' empty' : ''}`}>
            {s.empty ? (
              <>
                <span className="avatar spot-ghost" aria-hidden="true">?</span>
                <span className="spot-name">Open spot</span>
                <span className="spot-pts">Post today to claim it</span>
              </>
            ) : (
              <Link to={`/u/${s.username}`} className="spot-link">
                <Avatar user={s} />
                <span className="spot-name">{s.full_name}</span>
                <span className="spot-handle">@{s.username}</span>
                <span className="spot-pts"><b>{s.points}</b> pts · {s.entries} {s.entries === 1 ? 'entry' : 'entries'}</span>
                <span className="spot-areas" aria-label={`Grew in ${s.domains.map(d => DOMAINS[d].name).join(', ')}`}>
                  {s.domains.map(d => <i key={d} title={DOMAINS[d].name} style={{ background: `var(--${d})` }} />)}
                </span>
              </Link>
            )}
            <span className="step"><span className="place">{PLACE[s.rank]}</span></span>
          </li>
        ))}
      </ol>

      <p className="lb-me">
        {me
          ? (me.rank <= 3
            ? <>You're <b>#{me.rank}</b> today with {me.points} pts. Keep going!</>
            : <>You're <b>#{me.rank}</b> of {data.participants} today with {me.points} pts.</>)
          : <>You haven't logged growth today. <button type="button" className="au-link" onClick={onPost}>Post an entry</button> to join the board.</>}
        <span className="lb-rule">40 pts per entry. Ties go to whoever grew in more areas, then whoever got there first.</span>
      </p>
    </div>
  );
}
