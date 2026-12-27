import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Avatar from '../components/Avatar.jsx';
import HeroSlider from '../components/HeroSlider.jsx';
import LeaderboardSlide from '../components/Leaderboard.jsx';
import { useApp } from '../components/Layout.jsx';
import PostCard from '../components/PostCard.jsx';
import { DOMAINS, ICON, reducedMotion } from '../constants.jsx';
import { PAYMENT } from '../payment.js';
import { useToast } from '../toast.jsx';

const ringBg = m => { const a = m[0] * 3.6, b = a + m[1] * 3.6; return `conic-gradient(var(--physical) 0 ${a}deg, var(--academic) ${a}deg ${b}deg, var(--social) ${b}deg 360deg)`; };

function CountUp({ to }) {
  const [n, setN] = useState(reducedMotion() ? to : 0);
  useEffect(() => {
    if (reducedMotion()) { setN(to); return; }
    const t0 = performance.now(); let raf;
    const step = t => { const k = Math.min(1, (t - t0) / 1200); setN(Math.round(to * (1 - Math.pow(1 - k, 3)))); if (k < 1) raf = requestAnimationFrame(step); };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to]);
  return <span>{n.toLocaleString('en-IN')}</span>;
}

export function Chips({ active, counts, onPick }) {
  return (
    <div className="filters" role="group" aria-label="Filter by domain">
      {['social', 'physical', 'academic'].map(k => (
        <button key={k} className={`chip d-${k}`} aria-pressed={active === k} onClick={() => onPick(k)}>
          <span className="dot" />{DOMAINS[k].name} <span className="count">{counts?.[k] ?? ''}</span>
        </button>
      ))}
    </div>
  );
}

// A taste of the Accelerator form (real questions from backend/social/program.py)
const PROMO_QUESTIONS = [
  ['academic', ['What skill do you most want to learn in the next 3 months?', "What's your main career goal?"]],
  ['social', ['Do you feel your friends help you grow?', 'Would you like to meet new, like-minded people?']],
  ['physical', ['How many hours do you sleep on most nights?', "What's your fitness goal?"]],
];

const today = () => new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' });

export default function Feed() {
  const { user } = useAuth();
  const { openComposer, version, freshId } = useApp();
  const toast = useToast();
  const [filter, setFilter] = useState('all');
  const [filterOpen, setFilterOpen] = useState(false);
  const [scope, setScope] = useState('everyone');
  const [home, setHome] = useState(null);
  const [posts, setPosts] = useState([]);
  const [counts, setCounts] = useState(null);
  const [next, setNext] = useState(null);
  const [loading, setLoading] = useState(true);
  const page = useRef(1);

  useEffect(() => { api('/home/').then(setHome).catch(() => {}); }, [version]);

  const load = async (reset = true) => {
    setLoading(true);
    if (reset) page.current = 1;
    const q = new URLSearchParams({ scope, page: page.current });
    if (filter !== 'all') q.set('domain', filter);
    try {
      const d = await api(`/feed/?${q}`);
      setPosts(p => (reset ? d.results : [...p, ...d.results]));
      setCounts(d.domain_counts);
      setNext(d.next);
    } catch (e) { toast(e.message); }
    setLoading(false);
  };
  useEffect(() => { load(true); }, [filter, scope, version]); // eslint-disable-line react-hooks/exhaustive-deps

  const pulse = home?.pulse;
  const by = pulse?.by_domain || { physical: 0, academic: 0, social: 0 };

  return (
    <>
      <HeroSlider label="Today on Real Social">
        <section className="hero promo">
          <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
          <span className="eyebrow">Meet</span>
          <h1>Meet someone. <em>Make a plan.</em></h1>
          <p>Pick something you already love doing and invite someone along.</p>
          <div className="promo-qs" aria-label="Date ideas">
            <div className="promo-q d-academic">
              <span className="promo-q-head"><i />Academic</span>
              <ul><li>Talk about a book you both loved.</li><li>Debate a big idea over coffee.</li></ul>
            </div>
            <div className="promo-q d-social">
              <span className="promo-q-head"><i />Social</span>
              <ul><li>Try that new cafe.</li><li>Catch a movie and talk about it after.</li></ul>
            </div>
            <div className="promo-q d-physical">
              <span className="promo-q-head"><i />Adventure</span>
              <ul><li>Find a trekking partner.</li><li>Go for a sunrise run.</li></ul>
            </div>
          </div>
          <div className="promo-cta">
            <Link className="btn-primary" to="/dates">Explore dates <ICON.arrow /></Link>
          </div>
        </section>
        <section className="hero promo">
          <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
          <span className="eyebrow">New · Accelerator program</span>
          <h1>Grow faster, <em>with a plan.</em></h1>
          <p>A personal monthly plan for your studies, friendships and health, in a workbook made just for you.</p>
          <div className="promo-qs" aria-label="Some questions from the form">
            {PROMO_QUESTIONS.map(([k, qs]) => (
              <div key={k} className={`promo-q d-${k}`}>
                <span className="promo-q-head"><i />{DOMAINS[k].name}</span>
                <ul>{qs.map(q => <li key={q}>{q}</li>)}</ul>
              </div>
            ))}
          </div>
          <p className="promo-note">29 questions like these shape a workbook made only for you and your goals.</p>
          <div className="promo-cta">
            <Link className="btn-primary" to="/program?start=1">Join the Accelerator program <ICON.arrow /></Link>
            <span>From {PAYMENT.amount} a month · digital or printed · about 5 minutes</span>
          </div>
        </section>
        <section className="hero">
          <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
          <span className="eyebrow live">{today()} · live</span>
          <h1>People getting <em>better</em>, on purpose.</h1>
          <p>Every post is a before and after from someone you follow. No highlights, only progress.</p>
          <div className="pulse">
            <div className="big"><CountUp to={pulse?.people_today || 0} /><small>people logged growth today</small></div>
            <div>
              <div className="stack">
                <i style={{ flex: by.physical || 0.0001, background: 'var(--physical)' }} />
                <i style={{ flex: by.academic || 0.0001, background: 'var(--academic)' }} />
                <i style={{ flex: by.social || 0.0001, background: 'var(--social)' }} />
              </div>
              <div className="stack-legend">
                <span><i style={{ background: 'var(--physical)' }} />Physical <b>{by.physical}</b></span>
                <span><i style={{ background: 'var(--academic)' }} />Academic <b>{by.academic}</b></span>
                <span><i style={{ background: 'var(--social)' }} />Social <b>{by.social}</b></span>
              </div>
            </div>
          </div>
        </section>
        <LeaderboardSlide version={version} onPost={openComposer} />
      </HeroSlider>

      <section className="feed-head">
        {home?.circle?.length > 0 && (
          <>
            <span className="eyebrow">Streaks in your circle · ring shows their domain mix</span>
            <div className="streaks">
              {home.circle.map(f => (
                <Link key={f.username} className="streak" to={`/u/${f.username}`} style={{ textDecoration: 'none', color: 'inherit' }}
                  title={`${f.full_name} has posted ${f.streak_weeks} week${f.streak_weeks === 1 ? '' : 's'} in a row`}>
                  <span className="ring" style={{ background: ringBg(f.mix) }}><Avatar user={f} /></span>
                  <span className="nm">{f.full_name.split(' ')[0]}</span>
                  <span className="dd">{f.streak_weeks}w</span>
                </Link>
              ))}
            </div>
          </>
        )}
        <div className="filters feed-controls" role="group" aria-label="Feed controls">
          <button type="button" className="chip" aria-pressed={scope === 'everyone'} onClick={() => setScope('everyone')}>Everyone</button>
          <button type="button" className="chip" aria-pressed={scope === 'following'} onClick={() => setScope('following')}>Following</button>
          <button type="button" className="chip" aria-expanded={filterOpen} aria-controls="feed-categories"
            onClick={() => setFilterOpen(open => !open)}>
            Filter{filter !== 'all' && <span className="count">{DOMAINS[filter].name}</span>}
          </button>
          <div className="feed-categories" id="feed-categories" hidden={!filterOpen}>
            <Chips active={filter} counts={counts} onPick={category =>
              setFilter(current => current === category ? 'all' : category)
            } />
          </div>
        </div>
      </section>

      <div className="quick">
        <Avatar user={user} />
        <button className="fake" onClick={openComposer}>What did you get better at this week?</button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
        {posts.map(p => <PostCard key={p.id} post={p} isNew={p.id === freshId} onDeleted={id => setPosts(x => x.filter(y => y.id !== id))} />)}
        {!loading && posts.length === 0 && (
          <p className="empty">
            {scope === 'following'
              ? <>Nothing here yet. <Link to="/search">Find people to follow</Link>, switch to Everyone, or share your own first entry.</>
              : 'No growth posts in this domain yet. Be the first.'}
          </p>
        )}
        {loading && <p className="empty">Loading…</p>}
        {next && !loading && <button className="act" style={{ alignSelf: 'center' }} onClick={() => { page.current += 1; load(false); }}>Show more</button>}
      </div>
    </>
  );
}
