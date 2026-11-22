import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { DOMAINS, ICON, reducedMotion, timeAgo } from '../constants.jsx';
import { useToast } from '../toast.jsx';
import Avatar from './Avatar.jsx';
import Viz from './Viz.jsx';

function burst(btn) {
  if (reducedMotion()) return;
  const r = btn.getBoundingClientRect(), col = getComputedStyle(btn).getPropertyValue('--d') || 'currentColor';
  for (let i = 0; i < 10; i++) {
    const s = document.createElement('span');
    s.className = 'burst'; s.style.background = col;
    s.style.left = `${r.left + 18}px`; s.style.top = `${r.top + r.height / 2}px`;
    document.body.appendChild(s);
    const a = (Math.PI * 2 * i) / 10, dist = 26 + Math.random() * 18;
    s.animate(
      [{ transform: 'translate(-50%,-50%) scale(1)', opacity: 1 },
       { transform: `translate(calc(-50% + ${Math.cos(a) * dist}px), calc(-50% + ${Math.sin(a) * dist}px)) scale(0.3)`, opacity: 0 }],
      { duration: 620, easing: 'cubic-bezier(.2,.8,.2,1)' },
    ).onfinish = () => s.remove();
  }
}

function Photos({ p }) {
  if (!p.photo_before_url && !p.photo_after_url) return null;
  const one = (src, lbl) => src && (
    <figure className="ba-ph"><img src={src} alt={`${lbl} photo for ${p.title}`} loading="lazy" /><figcaption>{lbl}</figcaption></figure>
  );
  const both = p.photo_before_url && p.photo_after_url;
  return (
    <div className={`ba-photos${both ? '' : ' single'}${p.photo_after_url ? ' has-now' : ''}`}>
      {one(p.photo_before_url, 'Before')}{one(p.photo_after_url, 'Now')}
    </div>
  );
}

export default function PostCard({ post, isNew, onDeleted }) {
  const toast = useToast();
  const [p, setP] = useState(post);
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState('');
  const d = DOMAINS[p.domain];
  const mine = r => p.my_reactions.includes(r);

  const react = async (kind, btn) => {
    const on = !mine(kind);
    // update the screen straight away, then confirm with the server
    setP(x => ({ ...x, my_reactions: on ? [...x.my_reactions, kind] : x.my_reactions.filter(k => k !== kind),
      counts: { ...x.counts, [kind]: x.counts[kind] + (on ? 1 : -1) } }));
    if (on) burst(btn);
    if (on && kind === 'tries') toast('Added to your "Trying this" list');
    try {
      const r = await api(`/posts/${p.id}/react/`, { method: on ? 'POST' : 'DELETE', body: { kind } });
      setP(x => ({ ...x, counts: { ...x.counts, [kind]: r.count } }));
    } catch (e) {
      toast(e.message);
      setP(post);
    }
  };

  const ask = async e => {
    e.preventDefault();
    try {
      await api(`/posts/${p.id}/questions/`, { method: 'POST', body: { body: question } });
      setP(x => ({ ...x, counts: { ...x.counts, asks: x.counts.asks + 1 } }));
      setQuestion(''); setAsking(false);
      toast(`Question sent. ${p.author.full_name.split(' ')[0]} will see it in Activity.`);
    } catch (err) { toast(err.message); }
  };

  const report = async () => {
    if (!window.confirm('Report this post for review?')) return;
    try { const r = await api(`/posts/${p.id}/report/`, { method: 'POST', body: {} }); toast(r.detail); } catch (e) { toast(e.message); }
  };

  const remove = async () => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try { await api(`/posts/${p.id}/`, { method: 'DELETE' }); toast('Post deleted'); onDeleted?.(p.id); } catch (e) { toast(e.message); }
  };

  const Dom = ICON[p.domain];
  return (
    <article className={`post d-${p.domain}${isNew ? ' new' : ''}`}>
      <div className="post-top">
        <Avatar user={p.author} link />
        <div className="who">
          <Link className="who-link" to={`/u/${p.author.username}`}><b>{p.author.full_name}</b></Link>
          <span>{timeAgo(p.created_at)} ago</span>
        </div>
        <span className="tag"><Dom />{d.name}</span>
      </div>
      <h2>{p.title}</h2>
      <div className="delta" role="group" aria-label="Before and after">
        <div className="from"><div className="lbl">Before</div><div className="val">{p.before_value}</div></div>
        <div className="arrow"><ICON.arrow /></div>
        <div className="to"><div className="lbl">Now</div><div className="val">{p.after_value}</div></div>
      </div>
      <Photos p={p} />
      <Viz id={p.id} v={p.progress} />
      <div className="span-note">
        <span>Took <span className="mono">{p.time_taken || 'Not stated'}</span></span>
        {p.proof && <span>Proof: <span className="mono">{p.proof}</span></span>}
      </div>
      <p>{p.what_i_did}</p>
      <p className="learned"><span className="eyebrow">What I learned</span>{p.what_i_learned}</p>
      <div className="acts">
        <button className="act" aria-pressed={mine('inspired')} onClick={e => react('inspired', e.currentTarget)}>
          <ICON.spark />Inspired <span className="mono">{p.counts.inspired}</span>
        </button>
        <button className="act" aria-pressed={mine('tries')} onClick={e => react('tries', e.currentTarget)}>
          <ICON.try />I'll try this <span className="mono">{p.counts.tries}</span>
        </button>
        {!p.is_mine && (
          <button className="act" aria-expanded={asking} onClick={() => setAsking(a => !a)}>
            <ICON.ask />Ask how <span className="mono">{p.counts.asks}</span>
          </button>
        )}
        <span className="post-menu">
          {p.is_mine
            ? <button className="au-link" onClick={remove}>Delete</button>
            : <button className="au-link" onClick={report}>Report</button>}
        </span>
      </div>
      {asking && (
        <form className="ask-box" onSubmit={ask}>
          <input autoFocus maxLength={300} value={question} onChange={e => setQuestion(e.target.value)}
            placeholder={`Ask ${p.author.full_name.split(' ')[0]} how they did it`} />
          <button className="btn-primary" disabled={question.trim().length < 5}>Send</button>
        </form>
      )}
    </article>
  );
}
