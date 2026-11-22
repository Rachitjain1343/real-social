import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import Avatar from '../components/Avatar.jsx';
import FollowButton from '../components/FollowButton.jsx';
import { ICON, timeAgo } from '../constants.jsx';
import { useToast } from '../toast.jsx';

function groupOf(iso) {
  const d = new Date(iso), now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Today';
  if (now - d < 7 * 86400000) return 'This week';
  return 'Earlier';
}

function Reply({ item }) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [done, setDone] = useState(item.question.answer);
  if (done) return <span className="act-ic" title="Answered"><ICON.try /></span>;
  if (!open) return <button className="follow on" onClick={() => setOpen(true)}>Reply</button>;
  const send = async e => {
    e.preventDefault();
    try { await api(`/questions/${item.question.id}/answer/`, { method: 'POST', body: { answer: text } }); setDone(text); toast('Reply sent'); } catch (er) { toast(er.message); }
  };
  return (
    <form className="ask-box" onSubmit={send} style={{ flexBasis: '100%' }}>
      <input autoFocus maxLength={500} value={text} onChange={e => setText(e.target.value)} placeholder="Your answer" />
      <button className="btn-primary" disabled={text.trim().length < 2}>Send</button>
    </form>
  );
}

function Line({ it }) {
  const a = <b>{it.actor.full_name}</b>;
  const others = it.others > 0 ? <> and {it.others} other{it.others === 1 ? '' : 's'}</> : null;
  if (it.type === 'inspired') return <>{a}{others} {it.others > 0 ? 'were' : 'was'} inspired by your entry "{it.post.title}".</>;
  if (it.type === 'tries') return <>{a}{others} {it.others > 0 ? 'are' : 'is'} trying your method from "{it.post.title}".</>;
  if (it.type === 'follow') return <>{a} started following you.</>;
  return <>{a} asked how: "{it.question.body}"{it.question.answer && <><br /><span className="hint">You replied: {it.question.answer}</span></>}</>;
}

export default function Activity() {
  const { setUser } = useAuth();
  const [items, setItems] = useState(null);

  useEffect(() => {
    api('/activity/').then(d => {
      setItems(d);
      api('/activity/seen/', { method: 'POST' }).then(() => setUser(u => ({ ...u, unseen_activity: 0 }))).catch(() => {});
    }).catch(() => setItems([]));
  }, [setUser]);

  const ic = { inspired: ICON.spark, tries: ICON.try, ask: ICON.ask, follow: ICON.social };
  const groups = ['Today', 'This week', 'Earlier'].map(g => [g, (items || []).filter(i => groupOf(i.at) === g)]).filter(([, l]) => l.length);

  return (
    <div className="mp">
      <header className="search-head"><h1>Activity</h1></header>
      {items === null && <p className="empty">Loading…</p>}
      {items?.length === 0 && <p className="empty">Nothing yet. When people are inspired by your posts, follow you or ask how, it shows up here.</p>}
      {groups.map(([g, list]) => (
        <section key={g} className="act-group">
          <span className="eyebrow">{g}</span>
          <ul className="people">
            {list.map((it, i) => {
              const I = ic[it.type];
              return (
                <li key={i} className={it.fresh ? 'is-new' : ''} style={{ flexWrap: 'wrap' }}>
                  <Avatar user={it.actor} link />
                  <span className="act-t">
                    {it.post ? <Link to={`/u/${it.actor.username}`} style={{ color: 'inherit', textDecoration: 'none' }}><Line it={it} /></Link> : <Line it={it} />}
                    {' '}<span className="act-ago">{timeAgo(it.at)}</span>
                  </span>
                  {it.type === 'follow' ? <FollowButton person={{ ...it.actor, is_following: it.is_following_back }} />
                    : it.type === 'ask' ? <Reply item={it} />
                    : <span className="act-ic"><I /></span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
