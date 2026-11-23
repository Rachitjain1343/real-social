import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, firstError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { DOMAINS, DOMAIN_KEYS, ICON, Mark } from '../constants.jsx';
import { useToast } from '../toast.jsx';
import { LegalLinks } from './Legal.jsx';

// Full-screen wrapper used by every logged-out page
function Screen({ children }) {
  useEffect(() => {
    document.body.classList.add('auth-open');
    window.scrollTo(0, 0);
    return () => document.body.classList.remove('auth-open');
  }, []);
  return <div id="auth-root">{children}</div>;
}

function Showcase() {
  const card = (cls, d, init, color, name, from, to) => {
    const I = ICON[d];
    return (
      <div className={`au-card ${cls} d-${d}`}>
        <div className="au-row"><span className="avatar" style={{ background: color }}>{init}</span><b>{name}</b><span className="tag"><I />{DOMAINS[d].name}</span></div>
        <div className="au-delta"><span>{from}</span><ICON.arrow /><b>{to}</b></div>
      </div>
    );
  };
  return (
    <div className="au-art" aria-hidden="true">
      <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
      {card('c1', 'physical', 'AM', '#3553D1', 'Aarav', '1.2 km', '5.0 km')}
      {card('c2', 'academic', 'PN', '#7A4BC9', 'Priya', '0 problems', '84 solved')}
      {card('c3', 'social', 'KS', '#1F8A55', 'Kabir', 'Ate alone', '4 family dinners')}
    </div>
  );
}

function Password({ id, value, onChange, autoComplete, placeholder }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw">
      <input id={id} type={show ? 'text' : 'password'} autoComplete={autoComplete} placeholder={placeholder} value={value} onChange={onChange} />
      <button type="button" className="pw-toggle" onClick={() => setShow(s => !s)}>{show ? 'Hide' : 'Show'}</button>
    </div>
  );
}

const GOOGLE_CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID || '';
let gisScript = null;
function loadGoogleScript() {
  gisScript ||= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = resolve;
    s.onerror = () => { gisScript = null; reject(new Error('Could not load Google sign-in. Check your connection.')); };
    document.head.appendChild(s);
  });
  return gisScript;
}

// Google's own "Sign in with Google" button. Signs up on first use, logs in after.
// Renders nothing when VITE_GOOGLE_CLIENT_ID is not set.
function GoogleButton({ text = 'continue_with' }) {
  const { googleLogin } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const box = useRef(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!GOOGLE_CLIENT_ID) return;
    let gone = false;
    loadGoogleScript().then(() => {
      if (gone || !box.current) return;
      window.google.accounts.id.initialize({
        client_id: GOOGLE_CLIENT_ID,
        callback: async ({ credential }) => {
          setErr(''); setBusy(true);
          try {
            const d = await googleLogin(credential);
            toast(d.created ? `Welcome to Real Social, ${d.user.full_name.split(' ')[0]}!` : `Welcome back, ${d.user.full_name.split(' ')[0]}`);
            nav('/', { replace: true });
          } catch (er) { setErr(firstError(er.data) || er.message); setBusy(false); }
        },
      });
      const width = Math.max(200, Math.min(400, Math.floor(box.current.offsetWidth)));
      window.google.accounts.id.renderButton(box.current, { theme: 'outline', size: 'large', shape: 'pill', text, width });
    }).catch(er => !gone && setErr(er.message));
    return () => { gone = true; };
  }, [googleLogin, nav, toast, text]);

  if (!GOOGLE_CLIENT_ID) return null;
  return (
    <div className="au-google-wrap">
      <div className="au-or"><span>or</span></div>
      <div ref={box} className="au-google-btn" aria-busy={busy} />
      {busy && <p className="au-sub au-google-note">Signing you in…</p>}
      {err && <p className="au-err">{err}</p>}
    </div>
  );
}

function FormPage({ title, sub, children, footer, agree }) {
  return (
    <Screen>
      <section className="au au-form-page">
        <Showcase />
        <div className="au-panel">
          <Link className="au-back" to="/welcome">← Back</Link>
          <div className="brand"><Mark />Real Social</div>
          <h2>{title}</h2>
          <p className="au-sub">{sub}</p>
          {children}
          {footer && <p className="au-switch">{footer}</p>}
          <LegalLinks prefix={agree ? "By continuing, you agree to our " : null} />
        </div>
      </section>
    </Screen>
  );
}

export function Welcome() {
  return (
    <Screen>
      <section className="au au-welcome">
        <div className="au-copy">
          <div className="brand"><Mark />Real Social</div>
          <h1>The real <em>socialisation</em>.</h1>
          <p>A social app where you only share what makes you grow. Your body, your mind and the people you love.</p>
          <div className="au-domains"><span className="d-physical"><i />Physical</span><span className="d-academic"><i />Academic</span><span className="d-social"><i />Social</span></div>
          <div className="au-ctas">
            <Link className="btn-primary au-big" to="/signup">Create account</Link>
            <Link className="au-ghost" to="/login">I already have an account</Link>
          </div>
          <p className="au-fine">No selfies. No hauls. No hot takes. Only before and after.</p>
          <LegalLinks />
        </div>
        <Showcase />
      </section>
    </Screen>
  );
}

export function Login() {
  const { login } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ login: '', password: '', keep: true });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!f.login.trim() || !f.password) return setErr('Enter your email or username and your password.');
    setBusy(true);
    try {
      const u = await login(f.login.trim(), f.password, f.keep);
      toast(`Welcome back, ${u.full_name.split(' ')[0]}`);
      nav('/', { replace: true });
    } catch (er) { setErr(firstError(er.data) || er.message); }
    setBusy(false);
  };

  return (
    <FormPage agree title="Welcome back" sub="Log in to see who grew today." footer={<>New to Real Social? <Link to="/signup">Create an account</Link></>}>
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="li-user">Email or username</label><input id="li-user" autoComplete="username" placeholder="ananya.grows" value={f.login} onChange={e => setF({ ...f, login: e.target.value })} /></div>
        <div className="field"><label htmlFor="li-pass">Password</label><Password id="li-pass" autoComplete="current-password" placeholder="Your password" value={f.password} onChange={e => setF({ ...f, password: e.target.value })} /></div>
        <div className="au-line">
          <label className="au-check"><input type="checkbox" checked={f.keep} onChange={e => setF({ ...f, keep: e.target.checked })} /> Keep me logged in</label>
          <Link className="au-link" to="/forgot-password">Forgot password?</Link>
        </div>
        {err && <p className="au-err">{err}</p>}
        <button className="btn-primary au-big" type="submit" disabled={busy}>{busy ? 'Logging in…' : 'Log in'}</button>
      </form>
      <GoogleButton text="signin_with" />
    </FormPage>
  );
}

export function Signup() {
  const { register } = useAuth();
  const nav = useNavigate();
  const toast = useToast();
  const [f, setF] = useState({ full_name: '', username: '', email: '', password: '', domains: [...DOMAIN_KEYS] });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const toggle = k => setF(x => ({ ...x, domains: x.domains.includes(k) ? x.domains.filter(d => d !== k) : [...x.domains, k] }));

  const submit = async e => {
    e.preventDefault(); setErr('');
    const user = f.username.trim().toLowerCase().replace(/^@/, '');
    const msg = !f.full_name.trim() ? 'Add your full name.'
      : !/^[a-z0-9._]{3,20}$/.test(user) ? 'Usernames are 3 to 20 letters, numbers, dots or underscores.'
      : !/^\S+@\S+\.\S+$/.test(f.email.trim()) ? 'Enter a valid email address.'
      : f.password.length < 8 ? 'Use at least 8 characters for your password.'
      : !f.domains.length ? 'Pick at least one domain to grow in.' : '';
    if (msg) return setErr(msg);
    setBusy(true);
    try {
      await register({ ...f, username: user, email: f.email.trim() });
      toast('Account created. Welcome to Real Social!');
      nav('/', { replace: true });
    } catch (er) { setErr(firstError(er.data) || er.message); }
    setBusy(false);
  };

  return (
    <FormPage agree title="Start growing in public" sub="It takes a minute. You can add a photo after." footer={<>Already have an account? <Link to="/login">Log in</Link></>}>
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="su-name">Full name</label><input id="su-name" autoComplete="name" placeholder="Ananya Rao" value={f.full_name} onChange={set('full_name')} /></div>
        <div className="field"><label htmlFor="su-user">Username</label><input id="su-user" autoComplete="username" placeholder="ananya.grows" value={f.username} onChange={set('username')} /><span className="hint">Letters, numbers, dots and underscores.</span></div>
        <div className="field"><label htmlFor="su-email">Email</label><input id="su-email" type="email" autoComplete="email" placeholder="you@college.edu" value={f.email} onChange={set('email')} /></div>
        <div className="field"><label htmlFor="su-pass">Password</label><Password id="su-pass" autoComplete="new-password" placeholder="At least 8 characters" value={f.password} onChange={set('password')} /></div>
        <div className="field"><label>I want to grow in</label><div className="au-pick">
          {DOMAIN_KEYS.map(k => <button key={k} type="button" className={`d-${k}`} aria-pressed={f.domains.includes(k)} onClick={() => toggle(k)}><i />{DOMAINS[k].name}</button>)}
        </div></div>
        {err && <p className="au-err">{err}</p>}
        <button className="btn-primary au-big" type="submit" disabled={busy}>{busy ? 'Creating…' : 'Create account'}</button>
      </form>
      <GoogleButton text="signup_with" />
    </FormPage>
  );
}

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const submit = async e => {
    e.preventDefault(); setErr('');
    try { const r = await api('/auth/password-reset/', { method: 'POST', body: { email }, auth: false }); setMsg(r.detail); } catch (er) { setErr(er.message); }
  };
  return (
    <FormPage title="Reset your password" sub="We'll email you a link to choose a new one." footer={<Link to="/login">Back to log in</Link>}>
      {msg ? <p className="note">{msg}</p> : (
        <form onSubmit={submit} noValidate>
          <div className="field"><label htmlFor="fp-email">Email</label><input id="fp-email" type="email" autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} placeholder="you@college.edu" /></div>
          {err && <p className="au-err">{err}</p>}
          <button className="btn-primary au-big" type="submit">Send reset link</button>
        </form>
      )}
    </FormPage>
  );
}

export function ResetPassword() {
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const submit = async e => {
    e.preventDefault(); setErr('');
    try {
      const r = await api('/auth/password-reset/confirm/', { method: 'POST', auth: false, body: { uid: params.get('uid'), token: params.get('token'), new_password: pw } });
      toast(r.detail); nav('/login');
    } catch (er) { setErr(firstError(er.data) || er.message); }
  };
  return (
    <FormPage title="Choose a new password" sub="Use at least 8 characters." footer={<Link to="/login">Back to log in</Link>}>
      <form onSubmit={submit} noValidate>
        <div className="field"><label htmlFor="rp-pass">New password</label><Password id="rp-pass" autoComplete="new-password" value={pw} onChange={e => setPw(e.target.value)} placeholder="At least 8 characters" /></div>
        {err && <p className="au-err">{err}</p>}
        <button className="btn-primary au-big" type="submit">Save password</button>
      </form>
    </FormPage>
  );
}
