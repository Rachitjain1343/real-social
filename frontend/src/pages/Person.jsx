import { useEffect, useState } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { api } from '../api.js';
import Avatar from '../components/Avatar.jsx';
import FollowButton from '../components/FollowButton.jsx';
import GrowthChart from '../components/GrowthChart.jsx';
import PostCard from '../components/PostCard.jsx';
import { DOMAINS, DOMAIN_KEYS } from '../constants.jsx';

export default function Person() {
  const { username } = useParams();
  const [u, setU] = useState(null);
  const [posts, setPosts] = useState([]);
  const [counts, setCounts] = useState({});
  const [missing, setMissing] = useState(false);
  const [tab, setTab] = useState('entries');

  useEffect(() => {
    setU(null); setMissing(false); setTab('entries');
    api(`/users/${username}/`).then(setU).catch(() => setMissing(true));
    api(`/users/${username}/posts/`).then(d => { setPosts(d.results); setCounts(d.domain_counts); }).catch(() => {});
  }, [username]);

  if (missing) return <div className="mp"><Link className="back" to="/search">← Find people</Link><p className="empty">This profile does not exist.</p></div>;
  if (!u) return <p className="empty">Loading…</p>;
  if (u.is_me) return <Navigate to="/profile" replace />;
  const mx = Math.max(1, ...DOMAIN_KEYS.map(k => counts[k] || 0));

  return (
    <div className="mp">
      <Link className="back" to="/search">← Find people</Link>
      <header className="mp-head">
        <Avatar user={u} />
        <h1>{u.full_name}</h1>
        <p className="mp-handle">@{u.username}</p>
        {u.bio && <p className="mp-bio">{u.bio}</p>}
        <div className="mp-stats">
          <span><b>{u.posts}</b> {u.posts === 1 ? 'entry' : 'entries'}</span>
          <span><b>{u.followers.toLocaleString('en-IN')}</b> followers</span>
          <span><b>{u.following}</b> following</span>
        </div>
        <div style={{ marginTop: 16 }}>
          <FollowButton person={u} onChange={r => setU(x => ({ ...x, is_following: r.following, followers: r.followers }))} />
        </div>
      </header>
      <section className="mp-domains" aria-label="Growth by domain">
        {DOMAIN_KEYS.map(k => (
          <div key={k} className={`mp-row d-${k}`}>
            <span className="mp-name"><i />{DOMAINS[k].name}</span>
            <span className="mp-bar"><i style={{ width: `${Math.round(((counts[k] || 0) / mx) * 100)}%` }} /></span>
            <span className="mp-lvl">{counts[k] || 0}</span>
          </div>
        ))}
      </section>
      <nav className="mp-tabs" aria-label="Show">
        <button aria-pressed={tab === 'entries'} onClick={() => setTab('entries')}>Entries</button>
        <button className="mp-tab-growth" aria-pressed={tab === 'growth'} onClick={() => setTab('growth')}>Growth</button>
      </nav>
      {tab === 'growth' ? <GrowthChart username={u.username} /> : <>
      {!u.is_following && <p className="note">You're not following {u.full_name.split(' ')[0]} yet, so these posts don't appear in your feed.</p>}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {posts.map(p => <PostCard key={p.id} post={p} />)}
        {posts.length === 0 && <p className="empty">No entries yet.</p>}
      </div>
      </>}
    </div>
  );
}
