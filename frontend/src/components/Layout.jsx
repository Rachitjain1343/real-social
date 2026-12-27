import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ICON, Mark } from '../constants.jsx';
import { LegalLinks } from '../pages/Legal.jsx';
import Avatar from './Avatar.jsx';
import Composer from './Composer.jsx';
import Triangle from './Triangle.jsx';

const AppCtx = createContext(null);
export const useApp = () => useContext(AppCtx);

function Side({ stats, openComposer }) {
  return (
    <aside className="side">
      <section className="panel">
        <span className="eyebrow">Your balance · last 30 days</span>
        {stats ? <Triangle vals={stats.balance_30d} size={240} /> : <div style={{ height: 240 }} />}
        <p>{stats?.balance_note || ' '}</p>
      </section>
      <section className="panel">
        <span className="eyebrow">This week's prompt</span>
        <div className="prompt">What can you do today that you couldn't do three months ago?</div>
        <button className="btn-primary" onClick={() => openComposer()}>Answer with a post</button>
      </section>
      <section className="panel">
        <h3>What makes a post</h3>
        <ul className="rule-list">
          <li>One domain: physical, academic or social</li>
          <li>A clear before and now</li>
          <li>What you actually did</li>
          <li>One thing you learned</li>
        </ul>
      </section>
    </aside>
  );
}

export default function Layout() {
  const { user, refreshMe } = useAuth();
  const loc = useLocation();
  const [composing, setComposing] = useState(false);
  const [stats, setStats] = useState(null);
  const [version, setVersion] = useState(0);   // bumps after each new post
  const [freshId, setFreshId] = useState(null);

  const loadStats = useCallback(() => api('/stats/me/').then(setStats).catch(() => {}), []);
  useEffect(() => { loadStats(); }, [loadStats, version]);

  const isFeed = loc.pathname === '/';
  useEffect(() => {
    document.body.classList.toggle('on-profile', !isFeed);
    return () => document.body.classList.remove('on-profile');
  }, [isFeed]);
  // keep the Activity badge fresh when moving between pages
  useEffect(() => { refreshMe().catch(() => {}); window.scrollTo(0, 0); }, [loc.pathname, refreshMe]);

  const openComposer = () => setComposing(true);
  const onPosted = post => { setFreshId(post.id); setVersion(v => v + 1); refreshMe().catch(() => {}); };

  const badge = user?.unseen_activity > 0 && loc.pathname !== '/activity'
    ? <i className="badge-dot">{user.unseen_activity > 9 ? '9+' : user.unseen_activity}</i> : null;

  return (
    <AppCtx.Provider value={{ openComposer, version, freshId, stats, reloadStats: loadStats }}>
      <div className="app">
        <aside className="rail">
          <Link className="brand" to="/" style={{ color: 'inherit', textDecoration: 'none' }}><Mark />Real Social</Link>
          <nav className="nav" aria-label="Main">
            <NavLink to="/" end><ICON.home />Home</NavLink>
            <NavLink to="/search"><ICON.search />Search</NavLink>
            <NavLink to="/dates"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></svg>Dates</NavLink>
            <button type="button" onClick={openComposer}><ICON.create />Create</button>
            <NavLink to="/activity"><span className="ic"><ICON.activity />{badge}</span>Activity</NavLink>
            <NavLink to="/profile"><ICON.profile />Profile</NavLink>
            <NavLink to="/accelerator"><ICON.rocket />Growth accelerator</NavLink>
            <NavLink to="/program"><ICON.bolt />Accelerator program</NavLink>
          </nav>
          <p className="rail-note">Only progress gets posted here. No selfies, no hauls, no hot takes. Every entry says what changed and what it took.</p>
          <LegalLinks />
          <Link className="rail-me" to="/profile" style={{ color: 'inherit', textDecoration: 'none' }}>
            <Avatar user={user} style={{ width: 36, height: 36, fontSize: 13 }} />
            <div><b>{user.full_name}</b><span>Level {stats?.overall_level ?? '…'} overall</span></div>
          </Link>
        </aside>

        <main className="main"><Outlet /></main>

        {isFeed && <Side stats={stats} openComposer={openComposer} />}
      </div>

      <nav className="tabbar" aria-label="Main">
        <NavLink to="/" end><ICON.home />Home</NavLink>
        <NavLink to="/search"><ICON.search />Search</NavLink>
            <NavLink to="/dates"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></svg>Dates</NavLink>
        <button type="button" className="tab-create" onClick={openComposer}><ICON.create />Create</button>
        <NavLink to="/activity"><span className="ic"><ICON.activity />{badge}</span>Activity</NavLink>
        <NavLink to="/accelerator"><ICON.rocket />Grow</NavLink>
        <NavLink to="/profile"><Avatar user={user} className="tab-av avatar" />Profile</NavLink>
      </nav>

      {composing && <Composer onClose={() => setComposing(false)} onPosted={onPosted} />}
    </AppCtx.Provider>
  );
}
