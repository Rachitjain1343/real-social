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

// UPI ID under the QR, with a Copy button (for paying from the same phone, where scanning is impossible)
export function UpiId() {
  const toast = useToast();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(PAYMENT.upiId);
    } catch {
      // older browsers / http: select the text so a long-press or Ctrl+C copies it
      const r = document.createRange(); r.selectNodeContents(document.getElementById('upi-id'));
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(r);
      toast('Press Ctrl+C (or long-press) to copy the UPI ID.'); return;
    }
    setCopied(true); toast('UPI ID copied'); setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="pg-upi">
      <span className="pg-upi-label">UPI ID</span>
      <div className="pg-upi-row">
        <code id="upi-id">{PAYMENT.upiId}</code>
        <button type="button" className="pg-upi-copy" onClick={copy} aria-label={`Copy UPI ID ${PAYMENT.upiId}`}>
          {copied ? 'Copied' : 'Copy'}</button>
      </div>
    </div>
  );
}

const COPIES = [
  { key: 'digital', name: 'Digital copy', price: () => PAYMENT.amount, note: 'Sent to you on WhatsApp and by email.' },
  { key: 'print', name: 'Printed copy', price: () => PAYMENT.printAmount,
    note: 'Printed and delivered to your door by Porter. You pay the delivery fee when it arrives. Indore only for now.' },
];

// Someone gifted this person the workbook: use the gift code instead of paying
function GiftRedeem({ app, gift, onDone }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const use = async () => {
    setBusy(true); setErr('');
    try {
      await api('/accelerator/payment/', { method: 'POST', body: { gift: gift.code } });
      localStorage.removeItem('rs-gift');
      toast(`Gift from ${gift.giver_name} used. Your workbook is on the way!`);
      await onDone();
    } catch (er) { setErr(er.data?.errors?.gift || firstError(er.data) || er.message); }
    setBusy(false);
  };
  return (
    <section className="pg-pay gift-redeem" aria-label="Your gift">
      <h2><ICON.gift />{gift.giver_name} gifted you this workbook</h2>
      <p className="gift-wish">{gift.giver_name} wishes you amazing growth in the year ahead!</p>
      {gift.note && <blockquote className="gift-note">“{gift.note}”<cite>{gift.giver_name}</cite></blockquote>}
      <p>It's already paid for: a <b>digital copy</b>, sent to you on WhatsApp at <b>{app.answers.whatsapp}</b> or by email at <b>{app.answers.email}</b>.</p>
      <div className="pg-keep-actions">
        <button type="button" className="btn-primary" disabled={busy} onClick={use}><ICON.gift />{busy ? 'Using your gift…' : 'Use my gift'}</button>
      </div>
      {err && <span className="pg-err" role="alert">{err}</span>}
    </section>
  );
}

function PaymentBox({ app, onDone }) {
  const toast = useToast();
  const [ref, setRef] = useState(app.payment_reference || '');
  const [copy, setCopy] = useState(app.workbook_format || 'digital');
  const [address, setAddress] = useState(app.delivery_address || '');
  const [pincode, setPincode] = useState(app.delivery_pincode || '');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(app.payment_status === 'pending');
  const [couponOpen, setCouponOpen] = useState(!!app.coupon_code);
  const [couponCode, setCouponCode] = useState(app.coupon_code || '');
  const [coupon, setCoupon] = useState(null);       // { code, label, amount, full_amount } once applied
  const [couponMsg, setCouponMsg] = useState('');
  const [couponBusy, setCouponBusy] = useState(false);
  const print = copy === 'print';
  const price = print ? PAYMENT.printAmount : (coupon?.amount || PAYMENT.amount);

  const applyCoupon = async (code = couponCode, fmt = copy) => {
    setCouponMsg(''); setErrs(e => ({ ...e, coupon: undefined }));
    if (!code.trim()) { setCouponMsg('Enter a coupon code.'); return; }
    setCouponBusy(true);
    try { setCoupon(await api('/accelerator/coupon/', { method: 'POST', body: { code, format: fmt } })); }
    catch (er) { setCoupon(null); setCouponMsg(er.data?.errors?.coupon || firstError(er.data) || er.message); }
    setCouponBusy(false);
  };
  // Re-check a saved coupon when the box opens again, and when the copy changes
  useEffect(() => { if (app.coupon_code && !print) applyCoupon(app.coupon_code, 'digital'); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const pickCopy = key => {
    setCopy(key);
    if (coupon && key === 'print') { setCoupon(null); setCouponMsg(`${coupon.code} works only on the digital copy.`); }
    else if (couponCode.trim() && key === 'digital' && !coupon) applyCoupon(couponCode, 'digital');
  };

  const submit = async e => {
    e.preventDefault();
    const local = {};
    if (print && address.trim().length < 10) local.address = 'Enter your full delivery address: house, street and area.';
    if (print && !/^45[23]\d{3}$/.test(pincode.replace(/\s/g, ''))) local.pincode = 'Printed copies are delivered only in Indore. Enter an Indore pincode (452xxx or 453xxx).';
    if (!ref.trim()) local.reference = 'Enter the UPI transaction ID from your payment app.';
    setErrs(local);
    if (Object.keys(local).length) return;
    setBusy(true);
    try {
      await api('/accelerator/payment/', { method: 'POST', body: { reference: ref, format: copy, address, pincode, coupon: print ? '' : (coupon?.code || '') } });
      toast("Thanks! We'll confirm your payment soon.");
      setEditing(false); await onDone();
    } catch (er) { setErrs(er.data?.errors || { reference: firstError(er.data) || er.message }); }
    setBusy(false);
  };

  if (app.payment_status === 'submitted' && !editing) return (
    <div className="pg-workbook pg-pay-wait">
      <ICON.activity />
      <p><b>We're checking your payment.</b> Transaction ID <b>{app.payment_reference}</b>, sent {fmtDate(app.payment_submitted_at)},
        for a <b>{app.workbook_format === 'print' ? 'printed' : 'digital'} copy ({app.amount_due || (app.workbook_format === 'print' ? PAYMENT.printAmount : PAYMENT.amount)}{app.coupon_code ? ` with ${app.coupon_code}` : ''})</b>.
        {app.workbook_format === 'print' && <> Delivery to <b>{app.delivery_address}, {app.delivery_pincode}</b>.</>}
        {' '}We usually confirm within 24 hours, then start your personal workbook.{' '}
        <button type="button" className="au-link" onClick={() => setEditing(true)}>Change these details</button></p>
    </div>
  );

  return (
    <section className="pg-pay" aria-label="Payment">
      <h2>Almost done: choose your copy and pay</h2>
      <p className="hint">Your personal workbook is made after your payment is confirmed. By paying you agree to the <Link to="/program-terms" target="_blank">Accelerator program terms</Link> (paid each month, non-refundable).</p>

      <fieldset className="pg-copies">
        <legend className="pg-label">Do you want a digital or a printed copy?</legend>
        <div className="pg-copy-row" role="radiogroup">
          {COPIES.map(c => (
            <label key={c.key} className="pg-copy" data-on={copy === c.key || undefined}>
              <input type="radio" name="copy" value={c.key} checked={copy === c.key} onChange={() => pickCopy(c.key)} />
              <span className="pg-copy-top"><b>{c.name}</b><span className="pg-copy-price">
                {c.key === 'digital' && coupon ? <><s>{c.price()}</s> {coupon.amount}</> : c.price()}</span></span>
              <span className="pg-copy-note">{c.note}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className="pg-coupon">
        {!couponOpen
          ? <button type="button" className="au-link" onClick={() => setCouponOpen(true)}>Have a coupon code?</button>
          : <>
            <label htmlFor="coupon" className="pg-label">Coupon code</label>
            <div className="pg-pay-row">
              <input id="coupon" className="pg-input pg-coupon-input" autoComplete="off" autoCapitalize="characters" maxLength={20}
                placeholder="e.g. RSNY50" value={couponCode} aria-invalid={!!(couponMsg || errs.coupon)}
                onChange={e => { setCouponCode(e.target.value); if (coupon) setCoupon(null); }}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} />
              <button type="button" className="act pg-coupon-btn" disabled={couponBusy || print} onClick={() => applyCoupon()}>
                {couponBusy ? 'Checking…' : 'Apply'}</button>
            </div>
            {coupon && !print && <span className="pg-ok" role="status"><b>{coupon.code} applied:</b> {coupon.label}. You pay <b>{coupon.amount}</b> instead of {coupon.full_amount}.</span>}
            {(couponMsg || errs.coupon) && <span className="pg-err" role="alert">{couponMsg || errs.coupon}</span>}
            {print && !couponMsg && <span className="hint">Coupons work only on the digital copy.</span>}
          </>}
      </div>

      {print && (
        <div className="pg-address">
          <div className="pg-field">
            <label htmlFor="addr" className="pg-label">Delivery address in Indore</label>
            <textarea id="addr" className="pg-input" rows={3} maxLength={300} autoComplete="street-address"
              placeholder="House / flat, street, area, landmark" value={address}
              onChange={e => setAddress(e.target.value)} aria-invalid={!!errs.address} />
            {errs.address && <span className="pg-err" role="alert">{errs.address}</span>}
          </div>
          <div className="pg-field pg-pin">
            <label htmlFor="pin" className="pg-label">Pincode</label>
            <input id="pin" className="pg-input" inputMode="numeric" autoComplete="postal-code" maxLength={7} placeholder="452001"
              value={pincode} onChange={e => setPincode(e.target.value)} aria-invalid={!!errs.pincode} />
            {errs.pincode && <span className="pg-err" role="alert">{errs.pincode}</span>}
          </div>
        </div>
      )}

      <div className="pg-pay-body">
        <div className="pg-qr">
          {PAYMENT.qrImage
            ? <img src={PAYMENT.qrImage} alt={`UPI QR code to pay ${PAYMENT.payeeName}`} width="200" height="200" />
            : <div className="pg-qr-ph" role="img" aria-label="Payment QR code coming soon"><ICON.camera /><span>QR code<br />coming soon</span></div>}
          {PAYMENT.upiId && <UpiId />}
        </div>
        <ol className="pg-steps">
          <li>Scan the QR with any UPI app (GPay, PhonePe, Paytm…){PAYMENT.upiId ? ', or copy the UPI ID and pay to it,' : ''} and pay <b>{price}</b>{PAYMENT.payeeName ? ` to ${PAYMENT.payeeName}` : ''}.</li>
          <li>Copy the <b>UPI transaction ID</b> (UTR, usually 12 digits) from the payment receipt.</li>
          <li>Paste it below and tap <b>I've paid</b>.</li>
          {print
            ? <li>Once your payment is verified, we print your personal workbook and send it by Porter to your address. Pay the Porter delivery fee when it arrives.</li>
            : <li>Once your payment is verified, you'll get your personal digital workbook on WhatsApp at <b>{app.answers.whatsapp}</b> or by email at <b>{app.answers.email}</b>.</li>}
        </ol>
      </div>
      <p className="pg-monthly"><b>Paid each month:</b> {PAYMENT.amount} for a digital copy, or {PAYMENT.printAmount} plus delivery for a printed one. After each month, fill in the form again, share how you've improved, and pay for the next month to get a new workbook built on your progress.</p>
      <form className="pg-pay-form" onSubmit={submit} noValidate>
        <label htmlFor="utr" className="pg-label">UPI transaction ID (UTR)</label>
        <div className="pg-pay-row">
          <input id="utr" className="pg-input" inputMode="text" autoComplete="off" maxLength={30} placeholder="e.g. 412345678901"
            value={ref} onChange={e => setRef(e.target.value)} aria-invalid={!!errs.reference} disabled={busy} />
          <button className="btn-primary" disabled={busy}>{busy ? 'Sending…' : `I've paid ${price}`}</button>
        </div>
        {(errs.reference || errs.format) && <span className="pg-err" role="alert">{errs.reference || errs.format}</span>}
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
  const [gift, setGift] = useState(null);         // a gift waiting to be used: { code, giver_name, note, ... }

  // A gift code from the email link (?gift=), kept in localStorage through sign-up
  useEffect(() => {
    const code = params.get('gift') || localStorage.getItem('rs-gift');
    if (!code) return;
    localStorage.setItem('rs-gift', code);
    api('/accelerator/gift/check/', { method: 'POST', body: { code } }).then(g => {
      if (g.own_gift) { localStorage.removeItem('rs-gift'); toast("That's a gift you gave, so it's for the other person to use."); return; }
      if (g.used_by_you) { localStorage.removeItem('rs-gift'); return; }
      setGift(g);
    }).catch(e => { localStorage.removeItem('rs-gift'); toast(firstError(e.data) || e.message); });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const load = () => api('/accelerator/').then(d => {
    setData(d);
    if (d.application) { setMode('joined'); setAnswers(d.application.answers); setGuardian(d.application.guardian_ok); }
    else { setMode(params.get('start') ? 'form' : 'intro'); setAnswers({ ...EMPTY, ...d.prefill }); }
    if (params.get('start') || params.get('gift')) setParams({}, { replace: true });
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
        {gift && <p className="gift-banner"><ICON.gift /><span><b>{gift.giver_name} gifted you this workbook.</b> Fill in the form below, then use your gift instead of paying.</span></p>}
        <span className="eyebrow">Personal program</span>
        <h1>The <em>Accelerator</em> program.</h1>
        <p>A personal program to help you grow in your studies, your friendships and your health.</p>
        <ul className="pg-points">
          <li><ICON.academic />A plan built around your college, goals and time</li>
          <li><ICON.social />Ideas to build better friendships and meet like-minded people</li>
          <li><ICON.physical />Nudges to stay active and keep your energy up</li>
          <li><ICON.activity />Every month: share your progress, get a new workbook</li>
        </ul>
        <button className="btn-primary pg-join" onClick={() => { setMode('form'); setStep(0); top(); }}>{gift ? 'Fill in the form' : 'Join the Accelerator program'} <ICON.arrow /></button>
        <span className="pg-time">{PAYMENT.amount ? `${PAYMENT.amount} a month digital, ${PAYMENT.printAmount} printed · ` : ''}a new workbook every month · 29 short questions, about 5 minutes · <Link to="/program-terms">Program terms</Link></span>
        <Link className="act pg-gift-link" to="/gift"><ICON.gift />Gift it to someone</Link>
      </section>
    </div>
  );

  if (mode === 'joined') {
    const app = data.application;
    const paid = app.payment_status === 'confirmed';
    const gifted = (app.payment_reference || '').startsWith('GIFT');
    return (
      <div className="pg">
        <section className="panel pg-done">
          <span className={`pg-check${paid ? '' : ' pending'}`} aria-hidden="true">{paid ? <ICON.try /> : <ICON.activity />}</span>
          <h1>{paid ? "You're in the Accelerator program." : 'Your form is in.'}</h1>
          <p>{paid ? (gifted ? `Your workbook was gifted to you. Gift used on ${fmtDate(app.payment_confirmed_at)}.` : `Payment confirmed on ${fmtDate(app.payment_confirmed_at)}.`)
            : `You filled in the form on ${fmtDate(app.joined_at, true)}.`}</p>
          {paid && gift && <p className="hint">You have another gift from <b>{gift.giver_name}</b>, but this month is already paid. Keep the gift email: the code still works.</p>}
          {!paid ? (gift ? <GiftRedeem app={app} gift={gift} onDone={load} /> : <PaymentBox app={app} onDone={load} />) : app.workbook_sent_at ? (
            <div className="pg-workbook sent">
              <ICON.try />
              {app.workbook_format === 'print'
                ? <p><b>Your printed workbook was sent on {fmtDate(app.workbook_sent_at)}.</b> Porter is delivering it to <b>{app.delivery_address}, {app.delivery_pincode}</b>. Pay the delivery fee when it arrives.</p>
                : <p><b>Your digital workbook was sent on {fmtDate(app.workbook_sent_at)}.</b> Check your email at <b>{app.answers.email}</b> (and its Spam folder) and WhatsApp at <b>{app.answers.whatsapp}</b>.</p>}
            </div>
          ) : (
            <div className="pg-workbook">
              <ICON.academic />
              {app.workbook_format === 'print'
                ? <p><b>Payment confirmed. Your personal printed workbook is on the way.</b> We're making it for you and will send it by Porter to <b>{app.delivery_address}, {app.delivery_pincode}</b>. Pay the delivery fee when it arrives.</p>
                : <p><b>Payment confirmed. Your personal digital workbook is on the way.</b> We're making it for you and will send it to <b>{app.answers.email}</b> or on WhatsApp at <b>{app.answers.whatsapp}</b>.</p>}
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
            <Link className="act" to="/gift"><ICON.gift />Gift it to someone</Link>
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
