import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api, firstError, setTokens } from '../api.js';
import { useAuth } from '../auth.jsx';
import Avatar from '../components/Avatar.jsx';
import GrowthChart from '../components/GrowthChart.jsx';
import { useApp } from '../components/Layout.jsx';
import { DOMAINS, DOMAIN_KEYS, timeAgo } from '../constants.jsx';
import { shrinkImage } from '../images.js';
import { useToast } from '../toast.jsx';

function EditProfile({ user, onDone }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({ full_name: user.full_name, bio: user.bio || '', domains: user.domains || [] });
  const [pw, setPw] = useState({ current_password: '', new_password: '' });
  const [err, setErr] = useState('');
  const toggle = k => setF(x => ({ ...x, domains: x.domains.includes(k) ? x.domains.filter(d => d !== k) : [...x.domains, k] }));

  const save = async e => {
    e.preventDefault(); setErr('');
    try {
      setUser(await api('/me/', { method: 'PATCH', body: f }));
      if (pw.new_password) await api('/me/password/', { method: 'POST', body: pw });
      toast('Profile saved'); onDone();
    } catch (er) { setErr(firstError(er.data) || er.message); }
  };
  return (
    <form className="panel edit-box" onSubmit={save}>
      <div className="field"><label htmlFor="e-name">Full name</label><input id="e-name" maxLength={80} value={f.full_name} onChange={e => setF({ ...f, full_name: e.target.value })} /></div>
      <div className="field"><label htmlFor="e-bio">Bio</label><textarea id="e-bio" maxLength={200} value={f.bio} onChange={e => setF({ ...f, bio: e.target.value })} placeholder="What are you working on?" /></div>
      <div className="field"><label>I want to grow in</label><div className="au-pick">
        {DOMAIN_KEYS.map(k => <button key={k} type="button" className={`d-${k}`} aria-pressed={f.domains.includes(k)} onClick={() => toggle(k)}><i />{DOMAINS[k].name}</button>)}
      </div></div>
      <details>
        <summary className="au-link">Change password</summary>
        <div className="field"><label htmlFor="e-cur">Current password</label><input id="e-cur" type="password" autoComplete="current-password" value={pw.current_password} onChange={e => setPw({ ...pw, current_password: e.target.value })} /></div>
        <div className="field"><label htmlFor="e-new">New password</label><input id="e-new" type="password" autoComplete="new-password" value={pw.new_password} onChange={e => setPw({ ...pw, new_password: e.target.value })} placeholder="At least 8 characters" /></div>
      </details>
      {err && <p className="au-err">{err}</p>}
      <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="act" onClick={onDone}>Cancel</button>
        <button className="btn-primary">Save</button>
      </div>
    </form>
  );
}

function DeleteAccount({ user }) {
  const { setUser } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const [value, setValue] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const byPassword = user.has_password !== false;

  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!value.trim()) return setErr(byPassword ? 'Enter your password.' : `Type ${user.username} to confirm.`);
    setBusy(true);
    try {
      await api('/me/delete/', { method: 'POST', body: byPassword ? { password: value } : { confirm: value } });
      setTokens(null);
      setUser(null);
      toast('Your account has been deleted.');
      nav('/welcome', { replace: true });
    } catch (er) { setErr(firstError(er.data) || er.message); setBusy(false); }
  };

  return (
    <details className="panel danger-box">
      <summary>Delete account</summary>
      <form onSubmit={submit}>
        <p>This permanently deletes your account, your profile, all {user.post_count} of your entries and their photos, your reactions, questions and follows. <b>It cannot be undone.</b></p>
        {byPassword ? (
          <div className="field"><label htmlFor="del-pass">Your password</label><input id="del-pass" type="password" autoComplete="current-password" value={value} onChange={e => setValue(e.target.value)} /></div>
        ) : (
          <div className="field"><label htmlFor="del-user">Type <b>{user.username}</b> to confirm</label><input id="del-user" autoComplete="off" autoCapitalize="none" spellCheck={false} value={value} onChange={e => setValue(e.target.value)} /></div>
        )}
        {err && <p className="au-err">{err}</p>}
        <button className="btn-danger" disabled={busy}>{busy ? 'Deleting…' : 'Delete my account forever'}</button>
      </form>
    </details>
  );
}

export default function Profile() {
  const { user, setUser, logout } = useAuth();
  const { stats, version } = useApp();
  const toast = useToast();
  const nav = useNavigate();
  const [posts, setPosts] = useState([]);
  const [params] = useSearchParams();
  // /profile?tab=growth opens the Growth chart directly (linked from the Accelerator program)
  const [filter, setFilter] = useState(() => (params.get('tab') === 'growth' ? 'growth' : 'all'));
  const [open, setOpen] = useState(null);
  const [editing, setEditing] = useState(false);
  const [uploading, setUploading] = useState(false);

  useEffect(() => {
    if (filter === 'growth') return; // the chart loads its own data
    const q = filter === 'all' ? '' : `?domain=${filter}`;
    api(`/users/${user.username}/posts/${q}`).then(d => setPosts(d.results)).catch(e => toast(e.message));
  }, [user.username, filter, version, toast]);

  const upload = async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    setUploading(true);
    try {
      const blob = await shrinkImage(f, { max: 512, square: true });
      const fd = new FormData(); fd.append('avatar', blob, 'avatar.jpg');
      setUser(await api('/me/avatar/', { method: 'POST', form: fd }));
      toast('Profile photo updated everywhere');
    } catch (er) { toast(firstError(er.data) || er.message); }
    setUploading(false);
  };

  const remove = async id => {
    if (!window.confirm('Delete this post? This cannot be undone.')) return;
    try { await api(`/posts/${id}/`, { method: 'DELETE' }); setPosts(p => p.filter(x => x.id !== id)); toast('Post deleted'); } catch (e) { toast(e.message); }
  };

  const doLogout = async () => { await logout(); nav('/welcome'); };

  return (
    <div className="mp">
      <header className="mp-head">
        <Avatar user={user} />
        <label className="photo-btn">
          {uploading ? 'Uploading…' : user.avatar_url ? 'Change photo' : 'Upload photo'}
          <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={upload} disabled={uploading} />
        </label>
        <h1>{user.full_name}</h1>
        <p className="mp-handle">@{user.username}</p>
        {user.bio && <p className="mp-bio">{user.bio}</p>}
        <div className="mp-stats">
          <span><b>{user.post_count}</b> entries</span>
          <span><b>{user.following_count}</b> following</span>
          <span><b>{user.follower_count}</b> followers</span>
        </div>
        {!editing && <button className="au-link" style={{ marginTop: 12 }} onClick={() => setEditing(true)}>Edit profile</button>}
      </header>

      {editing && <EditProfile user={user} onDone={() => setEditing(false)} />}

      <section className="mp-domains" aria-label="Growth by domain">
        {DOMAIN_KEYS.map(k => {
          const s = stats?.domains?.[k];
          const pct = s?.progress_pct ?? 0;
          return (
            <div key={k} className={`mp-row d-${k}`}>
              <span className="mp-name"><i />{DOMAINS[k].name}</span>
              <span className="mp-bar" role="progressbar" aria-valuenow={pct} aria-valuemin="0" aria-valuemax="100" aria-label={`${DOMAINS[k].name} progress to next level`}><i style={{ width: `${pct}%` }} /></span>
              <span className="mp-lvl" title={s ? `${s.entries} entries · ${s.streak_weeks}-week streak` : ''}>Lv {s?.level ?? 1}</span>
            </div>
          );
        })}
      </section>
      <button className="au-link" onClick={doLogout} style={{ alignSelf: 'center', marginTop: -20 }}>Log out</button>
      <DeleteAccount user={user} />

      <nav className="mp-tabs" aria-label="Filter my entries">
        {['all', ...DOMAIN_KEYS].map(k => <button key={k} aria-pressed={filter === k} onClick={() => setFilter(k)}>{k === 'all' ? 'All' : DOMAINS[k].name}</button>)}
        <button className="mp-tab-growth" aria-pressed={filter === 'growth'} onClick={() => setFilter('growth')}>Growth</button>
      </nav>
      {filter === 'growth' ? <GrowthChart username={user.username} /> : (
      <ul className="mp-list">
        {posts.length ? posts.map(p => (
          <li key={p.id} className={`d-${p.domain}`}>
            <button className="mp-item" aria-expanded={open === p.id} onClick={() => setOpen(open === p.id ? null : p.id)}>
              <i className="mp-dot" />
              <span className="mp-t">{p.title}<small>{p.before_value} → {p.after_value}</small></span>
              <span className="mp-ago">{timeAgo(p.created_at)}</span>
            </button>
            {open === p.id && (
              <div className="mp-more">
                <p>{p.what_i_did}</p>
                <p className="mp-learn">{p.what_i_learned}</p>
                <p className="hint">{p.counts.inspired} inspired · {p.counts.tries} trying it · {p.counts.asks} questions</p>
                <button className="au-link" onClick={() => remove(p.id)}>Delete post</button>
              </div>
            )}
          </li>
        )) : <li className="mp-empty">Nothing here yet.</li>}
      </ul>
      )}
    </div>
  );
}
