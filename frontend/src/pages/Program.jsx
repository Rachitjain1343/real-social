import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useApp } from '../components/Layout.jsx';
import { api, firstError } from '../api.js';
import { ICON } from '../constants.jsx';
import { PAYMENT } from '../payment.js';
import { useToast } from '../toast.jsx';

// The Accelerator personal program: intro -> 5-step form -> joined.
// Questions come from the API (backend/social/program.py), so the form is built from them.

const EMPTY = { sport: { plays: false, which: '' }, top_goals: ['', '', ''], blockers: [] };

function isAnswered(q, v) {
  if (q.required === false) return true;
  if (q.type === 'sport') return !!v && (!v.plays || !!(v.which || '').trim());
  if (q.type === 'goals') return Array.isArray(v) && v.some(g => (g || '').trim());
  if (q.type === 'multi') return Array.isArray(v) && v.length > 0;
  return v !== undefined && v !== null && String(v).trim() !== '';
}

function Field({ q, value, onChange, error }) {
  const id = `q-${q.key}`;
  const label = <label htmlFor={id} className="pg-label">{q.label}{q.required === false && <span className="pg-opt"> (optional)</span>}</label>;
  const help = q.help && <span className="hint">{q.help}</span>;
  const err = error && <span className="pg-err" role="alert">{error}</span>;

  if (q.type === 'choice' || q.type === 'multi') {
    const multi = q.type === 'multi';
    const cur = multi ? (value || []) : value;
    const toggle = o => onChange(multi ? (cur.includes(o) ? cur.filter(x => x !== o) : [...cur, o]) : o);
    return (
      <fieldset className="pg-field" id={id} tabIndex={-1}>
        <legend className="pg-label">{q.label}</legend>{help}
        <div className="pg-options" role={multi ? 'group' : 'radiogroup'}>
          {q.options.map(o => {
            const on = multi ? cur.includes(o) : cur === o;
            return <button key={o} type="button" role={multi ? 'checkbox' : 'radio'} aria-checked={on} className="pg-option" onClick={() => toggle(o)}>{o}</button>;
          })}
        </div>{err}
      </fieldset>
    );
  }
  if (q.type === 'scale') {
    const v = value ?? Math.round((q.min + q.max) / 2);
    return (
      <div className="pg-field">
        {label}
        <div className="pg-scale">
          <input id={id} type="range" min={q.min} max={q.max} step="1" value={v} onChange={e => onChange(Number(e.target.value))}
            aria-valuetext={`${v} out of ${q.max}`} />
          <output htmlFor={id}>{value == null ? '–' : value}<small>/{q.max}</small></output>
        </div>
        <div className="pg-scale-ends"><span>{q.min} · {q.low}</span><span>{q.high} · {q.max}</span></div>
        {value == null && <span className="hint">Move the slider to answer.</span>}{err}
      </div>
    );
  }
  if (q.type === 'sport') {
    const v = value || EMPTY.sport;
    return (
      <fieldset className="pg-field" id={id} tabIndex={-1}>
        <legend className="pg-label">{q.label}</legend>
        <div className="pg-options" role="radiogroup">
          {[['Yes', true], ['No', false]].map(([t, b]) => (
            <button key={t} type="button" role="radio" aria-checked={v.plays === b && value != null} className="pg-option"
              onClick={() => onChange({ plays: b, which: b ? v.which : '' })}>{t}</button>
          ))}
        </div>
        {v.plays && <input className="pg-input" maxLength={60} placeholder="Which sport? e.g. cricket, badminton" value={v.which}
          onChange={e => onChange({ plays: true, which: e.target.value })} />}
        {err}
      </fieldset>
    );
  }
  if (q.type === 'goals') {
    const v = value || EMPTY.top_goals;
    return (
      <fieldset className="pg-field" id={id} tabIndex={-1}>
        <legend className="pg-label">{q.label}</legend>
        {[0, 1, 2].map(i => (
          <input key={i} className="pg-input" maxLength={120} placeholder={`Goal ${i + 1}${i ? ' (optional)' : ''}`} value={v[i] || ''}
            aria-label={`Goal ${i + 1}`} onChange={e => { const n = [...v]; n[i] = e.target.value; onChange(n); }} />
        ))}
        {err}
      </fieldset>
    );
  }
  const common = { id, className: 'pg-input', value: value ?? '', maxLength: q.max_length, 'aria-invalid': !!error };
  return (
    <div className="pg-field">
      {label}{help}
      {q.type === 'textarea'
        ? <textarea {...common} rows={4} onChange={e => onChange(e.target.value)} />
        : <input {...common} inputMode={q.type === 'number' ? 'numeric' : q.type === 'tel' ? 'tel' : undefined}
            type={q.type === 'number' ? 'number' : q.type === 'email' ? 'email' : q.type === 'tel' ? 'tel' : 'text'}
            min={q.min} max={q.max} autoComplete={{ full_name: 'name', email: 'email', whatsapp: 'tel', city: 'address-level2' }[q.key]}
            onChange={e => onChange(q.type === 'number' ? (e.target.value === '' ? '' : Number(e.target.value)) : e.target.value)} />}
      {err}
    </div>
  );
}

const fmtDate = (d, withYear = false) =>
  new Date(d).toLocaleDateString('en-IN', withYear ? { day: 'numeric', month: 'long', year: 'numeric' } : { day: 'numeric', month: 'long' });

function PaymentBox({ app, onDone }) {
  const toast = useToast();
  const [ref, setRef] = useState(app.payment_reference || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(app.payment_status === 'pending');

  const submit = async e => {
    e.preventDefault(); setErr('');
    if (!ref.trim()) { setErr('Enter the UPI transaction ID from your payment app.'); return; }
    setBusy(true);
    try {
      await api('/accelerator/payment/', { method: 'POST', body: { reference: ref } });
      toast("Thanks! We'll confirm your payment soon.");
      setEditing(false); await onDone();
    } catch (er) { setErr(er.data?.errors?.reference || firstError(er.data) || er.message); }
    setBusy(false);
  };

  if (app.payment_status === 'submitted' && !editing) return (
    <div className="pg-workbook pg-pay-wait">
      <ICON.activity />
      <p><b>We're checking your payment.</b> Transaction ID <b>{app.payment_reference}</b>, sent {fmtDate(app.payment_submitted_at)}.
        We usually confirm within 24 hours, then start your personal digital workbook.{' '}
        <button type="button" className="au-link" onClick={() => setEditing(true)}>Fix the transaction ID</button></p>
    </div>
  );

  return (
    <section className="pg-pay" aria-label="Payment">
      <h2>Almost done: complete your payment</h2>
      <p className="hint">Your personal digital workbook is made after your payment is confirmed. By paying you agree to the <Link to="/program-terms" target="_blank">Accelerator program terms</Link> (₹99 per month, non-refundable).</p>
      <div className="pg-pay-body">
        <div className="pg-qr">
          {PAYMENT.qrImage
            ? <img src={PAYMENT.qrImage} alt={`UPI QR code to pay ${PAYMENT.payeeName}`} width="200" height="200" />
            : <div className="pg-qr-ph" role="img" aria-label="Payment QR code coming soon"><ICON.camera /><span>QR code<br />coming soon</span></div>}
          {PAYMENT.upiId && <span className="pg-upi">UPI ID: <b>{PAYMENT.upiId}</b></span>}
        </div>
        <ol className="pg-steps">
          <li>Scan the QR with any UPI app (GPay, PhonePe, Paytm…) and pay <b>{PAYMENT.amount || 'the program fee'}</b>{PAYMENT.payeeName ? ` to ${PAYMENT.payeeName}` : ''}.</li>
          <li>Copy the <b>UPI transaction ID</b> (UTR, usually 12 digits) from the payment receipt.</li>
          <li>Paste it below and tap <b>I've paid</b>.</li>
          <li>Once your payment is verified, you'll get your personal digital workbook on WhatsApp at <b>{app.answers.whatsapp}</b> or by email at <b>{app.answers.email}</b>.</li>
        </ol>
      </div>
      <p className="pg-monthly"><b>{PAYMENT.amount} per month.</b> After each month, fill in the form again, share how you've improved, and pay for the next month to get a new workbook built on your progress.</p>
      <form className="pg-pay-form" onSubmit={submit} noValidate>
        <label htmlFor="utr" className="pg-label">UPI transaction ID (UTR)</label>
        <div className="pg-pay-row">
          <input id="utr" className="pg-input" inputMode="text" autoComplete="off" maxLength={30} placeholder="e.g. 412345678901"
            value={ref} onChange={e => setRef(e.target.value)} aria-invalid={!!err} disabled={busy} />
          <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : "I've paid"}</button>
        </div>
        {err && <span className="pg-err" role="alert">{err}</span>}
      </form>
    </section>
  );
}

export default function Program() {
  const toast = useToast();
  const { openComposer } = useApp();
  const [data, setData] = useState(null);
  const [loadErr, setLoadErr] = useState('');
  const [mode, setMode] = useState('intro');      // intro | form | joined
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState({});
  const [consent, setConsent] = useState(false);
  const [guardian, setGuardian] = useState(false);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [params, setParams] = useSearchParams();

  const load = () => api('/accelerator/').then(d => {
    setData(d);
    if (d.application) { setMode('joined'); setAnswers(d.application.answers); setGuardian(d.application.guardian_ok); }
    else { setMode(params.get('start') ? 'form' : 'intro'); setAnswers({ ...EMPTY, ...d.prefill }); }
    if (params.get('start')) setParams({}, { replace: true });
  }).catch(e => setLoadErr(e.message));
  useEffect(() => { load(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const sections = data?.sections || [];
  const section = sections[step];
  const last = step === sections.length - 1;
  const under18 = Number(answers.age) > 0 && Number(answers.age) < 18;
  const progress = useMemo(() => (sections.length ? Math.round(((step + 1) / sections.length) * 100) : 0), [step, sections.length]);

  const set = key => v => { setAnswers(a => ({ ...a, [key]: v })); setErrors(e => ({ ...e, [key]: undefined })); };
  const top = () => window.scrollTo({ top: 0, behavior: 'smooth' });

  const next = () => {
    const missing = {};
    section.questions.forEach(q => { if (!isAnswered(q, answers[q.key])) missing[q.key] = 'Please answer this.'; });
    setErrors(missing);
    if (Object.keys(missing).length) { document.getElementById(`q-${Object.keys(missing)[0]}`)?.focus(); return; }
    setStep(s => s + 1); top();
  };

  const submit = async () => {
    setBusy(true); setErrors({});
    const body = { answers: { ...answers, top_goals: (answers.top_goals || []).filter(g => (g || '').trim()) }, consent, guardian_ok: guardian };
    try {
      const r = await api('/accelerator/', { method: 'PUT', body });
      toast(r.created ? 'Form received! Complete your payment to get your workbook.' : 'Your answers are updated.');
      await load(); setStep(0); top();
    } catch (er) {
      const errs = er.data?.errors || {};
      setErrors(errs);
      const firstBad = sections.findIndex(s => s.questions.some(q => errs[q.key]));
      if (firstBad >= 0 && firstBad !== step) { setStep(firstBad); top(); }
      toast(firstError(er.data) || er.message);
    }
    setBusy(false);
  };

  const withdraw = async () => {
    if (!window.confirm('Leave the Accelerator program and delete your answers? This cannot be undone.')) return;
    try { await api('/accelerator/', { method: 'DELETE' }); toast('You have left the Accelerator program.'); await load(); } catch (e) { toast(e.message); }
  };

  if (loadErr) return (
    <div className="pg"><div className="panel">
      <p className="au-err">The Accelerator program could not load: {loadErr}</p>
      <button className="act pg-retry" onClick={() => { setLoadErr(''); load(); }}>Try again</button>
    </div></div>
  );
  if (!data) return <p className="empty">Loading…</p>;

  if (mode === 'intro') return (
    <div className="pg">
      <section className="hero pg-hero">
        <span className="orb o1" /><span className="orb o2" /><span className="orb o3" />
        <span className="eyebrow">Personal program</span>
        <h1>The <em>Accelerator</em> program.</h1>
        <p>A personal program to help you grow in your studies, your friendships and your health.</p>
        <ul className="pg-points">
          <li><ICON.academic />A plan built around your college, goals and time</li>
          <li><ICON.social />Ideas to build better friendships and meet like-minded people</li>
          <li><ICON.physical />Nudges to stay active and keep your energy up</li>
          <li><ICON.activity />Every month: share your progress, get a new workbook</li>
        </ul>
        <button className="btn-primary pg-join" onClick={() => { setMode('form'); setStep(0); top(); }}>Join the Accelerator program <ICON.arrow /></button>
        <span className="pg-time">{PAYMENT.amount ? `${PAYMENT.amount} per month · ` : ''}a new workbook every month · 29 short questions, about 5 minutes · <Link to="/program-terms">Program terms</Link></span>
      </section>
    </div>
  );

  if (mode === 'joined') {
    const app = data.application;
    const paid = app.payment_status === 'confirmed';
    return (
      <div className="pg">
        <section className="panel pg-done">
          <span className={`pg-check${paid ? '' : ' pending'}`} aria-hidden="true">{paid ? <ICON.try /> : <ICON.activity />}</span>
          <h1>{paid ? "You're in the Accelerator program." : 'Your form is in.'}</h1>
          <p>{paid ? `Payment confirmed on ${fmtDate(app.payment_confirmed_at)}.` : `You filled in the form on ${fmtDate(app.joined_at, true)}.`}</p>
          {!paid ? <PaymentBox app={app} onDone={load} /> : app.workbook_sent_at ? (
            <div className="pg-workbook sent">
              <ICON.try />
              <p><b>Your digital workbook was sent on {new Date(app.workbook_sent_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' })}.</b> Check your email at <b>{app.answers.email}</b> (and its Spam folder) and WhatsApp at <b>{app.answers.whatsapp}</b>.</p>
            </div>
          ) : (
            <div className="pg-workbook">
              <ICON.academic />
              <p><b>Payment confirmed. Your personal digital workbook is on the way.</b> We're making it for you and will send it to <b>{app.answers.email}</b> or on WhatsApp at <b>{app.answers.whatsapp}</b>.</p>
            </div>
          )}
          <div className="pg-keep">
            <p><b>Make sure to post your growth on your profile.</b> Every time you get better at something, share it as a post. Then see your growth trajectory in the <b>Growth</b> tab of your profile.</p>
            <div className="pg-keep-actions">
              <button type="button" className="btn-primary" onClick={openComposer}><ICON.create />Post your growth</button>
              <Link className="act" to="/profile?tab=growth">See your growth chart <ICON.arrow /></Link>
            </div>
          </div>
          <p className="hint">Focus area: <b>{app.answers.focus_area}</b> · Commitment: <b>{app.answers.commitment}/10</b></p>
          <div className="pg-actions">
            <button className="act" onClick={() => { setMode('form'); setStep(0); setConsent(false); top(); }}>Update my answers</button>
            <button className="act pg-leave" onClick={withdraw}>Leave and delete my answers</button>
          </div>
        </section>
        <p className="hint pg-privacy">Only you and the Real Social team can see your answers. See the <Link to="/privacy">Privacy Policy</Link>.</p>
      </div>
    );
  }

  return (
    <div className="pg">
      <div className="pg-progress" role="progressbar" aria-valuenow={progress} aria-valuemin="0" aria-valuemax="100" aria-label="Form progress">
        <i style={{ width: `${progress}%` }} />
      </div>
      <p className="eyebrow">Step {step + 1} of {sections.length} · {section.title}</p>
      <h1 className="pg-title">{section.title}</h1>

      <form className="panel pg-form" noValidate onSubmit={e => { e.preventDefault(); last ? submit() : next(); }}>
        {section.questions.map(q => <Field key={q.key} q={q} value={answers[q.key]} onChange={set(q.key)} error={errors[q.key]} />)}

        {last && (
          <div className="pg-consent">
            {under18 && (
              <label className="au-check"><input type="checkbox" checked={guardian} onChange={e => setGuardian(e.target.checked)} />
                I'm under 18 and a parent or guardian knows I'm joining.</label>
            )}
            {errors.guardian_ok && <span className="pg-err" role="alert">{errors.guardian_ok}</span>}
            <label className="au-check"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} />
              I agree to the <Link to="/program-terms" target="_blank">Accelerator program terms</Link>, and that Real Social can use my answers to plan my program and contact me on WhatsApp. Only I and the Real Social team can see them.</label>
            {errors.consent && <span className="pg-err" role="alert">{errors.consent}</span>}
          </div>
        )}

        <div className="pg-nav">
          {step > 0
            ? <button type="button" className="act" onClick={() => { setStep(s => s - 1); top(); }}>← Back</button>
            : <button type="button" className="act" onClick={() => setMode(data.application ? 'joined' : 'intro')}>Cancel</button>}
          <button className="btn-primary" disabled={busy || (last && !consent)}>
            {last ? (busy ? 'Sending…' : data.application ? 'Save my answers' : 'Join the Accelerator program') : 'Next →'}
          </button>
        </div>
      </form>
    </div>
  );
}
