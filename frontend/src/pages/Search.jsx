import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import FollowButton from '../components/FollowButton.jsx';
import { DOMAINS } from '../constants.jsx';

export default function Search() {
  const [q, setQ] = useState('');
  const [list, setList] = useState(null);

  useEffect(() => {
    const t = setTimeout(() => {
      api(`/users/?q=${encodeURIComponent(q.trim())}`).then(setList).catch(() => setList([]));
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  const term = q.trim().replace(/^@/, '');
  return (
    <div className="mp">
      <header className="search-head">
        <h1>Find people</h1>
        <label className="searchbox">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></svg>
          <input autoFocus type="search" autoComplete="off" placeholder="Search by username, like @priya.learns" value={q} onChange={e => setQ(e.target.value)} />
        </label>
      </header>
      <div id="results">
        {list === null ? <p className="empty">Loading…</p> : list.length === 0 ? (
          <p className="empty">{term ? `No one with the username "@${term}". Check the spelling or try part of a name.` : 'You follow everyone here already. Invite your friends!'}</p>
        ) : (
          <>
            {!term && <span className="eyebrow">Suggested for you</span>}
            <ul className="people">
              {list.map(u => (
                <li key={u.username}>
                  <Link className="person" to={`/u/${u.username}`}>
                    <Avatar user={u} />
                    <span className="person-t"><b>{u.full_name}</b><span>@{u.username} · {u.followers.toLocaleString('en-IN')} followers</span></span>
                    <span className="mix">{u.domains_posted.map(k => <i key={k} className={`d-${k}`} title={`Posts in ${DOMAINS[k].name}`} />)}</span>
                  </Link>
                  <FollowButton person={u} />
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
