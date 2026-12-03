import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, firstError } from '../api.js';
import { useAuth } from '../auth.jsx';
import { ICON } from '../constants.jsx';
import { PAYMENT } from '../payment.js';
import { useToast } from '../toast.jsx';
import { UpiId } from './Program.jsx';

// Gift a digital Accelerator workbook: the giver pays, we check the payment, then
// email the person a gift code (backend/social/gifts.py). They fill in the form themselves.

const STATUS = {
  submitted: "We're checking your payment",
  confirmed: 'Payment confirmed, sending the email',
  sent: 'Gift email sent',
  redeemed: 'They have used it',
};

const fmtDate = d => new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'long' });

export default function Gift() {
  const { user } = useAuth();
  const toast = useToast();
  const [gifts, setGifts] = useState(null);
  const [f, setF] = useState({ giver_name: user?.full_name || '', recipient_name: '', recipient_email: '', note: '' });
  const [ref, setRef] = useState('');
  const [errs, setErrs] = useState({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(null);           // the gift just submitted
  const [couponOpen, setCouponOpen] = useState(false);
  const [couponCode, setCouponCode] = useState('');
  const [coupon, setCoupon] = useState(null);
  const [couponMsg, setCouponMsg] = useState('');
  const price = coupon?.amount || PAYMENT.amount;

  const load = () => api('/accelerator/gifts/').then(d => setGifts(d.gifts)).catch(() => setGifts([]));
  useEffect(() => { load(); }, []);

  const set = k => e => { setF(v => ({ ...v, [k]: e.target.value })); setErrs(x => ({ ...x, [k]: undefined })); };

  const applyCoupon = async () => {
    setCouponMsg('');
    if (!couponCode.trim()) { setCouponMsg('Enter a coupon code.'); return; }
    try { setCoupon(await api('/accelerator/coupon/', { method: 'POST', body: { code: couponCode, format: 'digital' } })); }
    catch (er) { setCoupon(null); setCouponMsg(er.data?.errors?.coupon || firstError(er.data) || er.message); }
  };

  const submit = async e => {
    e.preventDefault();
    const local = {};
    if (f.giver_name.trim().length < 2) local.giver_name = 'Enter your name, as it should appear in the email.';
    if (f.recipient_name.trim().length < 2) local.recipient_name = 'Enter their name.';
    if (!/^\S+@\S+\.\S+$/.test(f.recipient_email.trim())) local.recipient_email = 'Enter a valid email address.';
    if (!ref.trim()) local.reference = 'Enter the UPI transaction ID from your payment app.';
    setErrs(local);
    if (Object.keys(local).length) { document.getElementById(`g-${Object.keys(local)[0]}`)?.focus(); return; }
    setBusy(true);
    try {
      const g = await api('/accelerator/gifts/', { method: 'POST', body: { ...f, reference: ref, coupon: coupon?.code || '' } });
      setSent(g); toast('Thanks! We\'ll check your payment, then email your gift.');
      setF(v => ({ ...v, recipient_name: '', recipient_email: '', note: '' })); setRef(''); setCoupon(null); setCouponCode('');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      load();
    } catch (er) {
      setErrs(er.data?.errors || { reference: firstError(er.data) || er.message });
      if (!er.data?.errors) toast(firstError(er.data) || er.message);
    }
    setBusy(false);
  };

  const giver = f.giver_name.trim() || 'You';
  const who = f.recipient_name.trim() || 'your friend';
  const field = (k, label, props = {}) => (
    <div className="pg-field">
      <label htmlFor={`g-${k}`} className="pg-label">{label}{props.optional && <span className="pg-opt"> (optional)</span>}</label>
      {props.hint && <span className="hint">{props.hint}</span>}
      {props.rows
        ? <textarea id={`g-${k}`} className="pg-input" rows={props.rows} maxLength={props.max} value={f[k]} onChange={set(k)} placeholder={props.placeholder} />
        : <input id={`g-${k}`} className="pg-input" type={props.type || 'text'} maxLength={props.max} value={f[k]} onChange={set(k)}
            placeholder={props.placeholder} autoComplete={props.auto || 'off'} aria-invalid={!!errs[k]} />}
      {errs[k] && <span className="pg-err" role="alert">{errs[k]}</span>}
    </div>
  );

  return (
    <div className="pg gift">
      <section className="panel gift-head">
        <span className="eyebrow"><ICON.gift />Gift</span>
        <h1>Gift the Accelerator workbook</h1>
        <p>Give a friend, sibling or classmate a month of the Accelerator program: a personal digital workbook built around their own goals for studies, friendships and health.</p>
        <ol className="gift-how">
          <li>Enter their name and email, and pay <b>{PAYMENT.amount}</b>.</li>
          <li>We check your payment (usually within 24 hours) and email them that <b>you</b> gifted it, with your wishes for an amazing year ahead.</li>
          <li>They fill in the form themselves, so the workbook is made for their goals. No payment needed from them.</li>
        </ol>
        <p className="hint"><Link to="/program">Back to the Accelerator program</Link></p>
      </section>

      {sent && (
        <div className="pg-workbook sent" role="status">
          <ICON.try />
          <p><b>Gift received.</b> Once we've checked your payment of {sent.amount_due} (transaction ID <b>{sent.payment_reference}</b>), we'll email <b>{sent.recipient_name}</b> at <b>{sent.recipient_email}</b>. You can follow it under <b>Your gifts</b> below.</p>
        </div>
      )}

      <form className="pg-pay" onSubmit={submit} noValidate aria-label="Gift a workbook">
        <h2>Who is it for?</h2>
        {field('recipient_name', 'Their name', { max: 80, placeholder: 'e.g. Ravi' })}
        {field('recipient_email', 'Their email', { type: 'email', max: 254, placeholder: 'name@example.com', hint: 'We send the gift here, once. Nothing else.' })}
        {field('giver_name', 'Your name, as it appears in the email', { max: 80, auto: 'name' })}
        {field('note', 'A short note from you', { optional: true, rows: 2, max: 300, placeholder: 'e.g. Proud of you. This is your year!' })}

        <figure className="gift-preview" aria-label="Preview of the email">
          <figcaption className="pg-label">What {who} will get</figcaption>
          <div className="gift-mail">
            <span className="gift-mail-from">From Real Social</span>
            <b className="gift-mail-subject">{giver} gifted you a Real Social Accelerator workbook</b>
            <p>Hi {f.recipient_name.trim() || '…'}, {giver} has gifted you a personal Accelerator workbook: a plan made just for you.</p>
            <p className="gift-mail-wish">{giver} wishes you amazing growth in the year ahead!</p>
            {f.note.trim() && <blockquote>“{f.note.trim()}”</blockquote>}
            <span className="gift-mail-btn">Open my gift</span>
          </div>
        </figure>

        <h2>Pay for the gift</h2>
        <div className="pg-coupon">
          {!couponOpen
            ? <button type="button" className="au-link" onClick={() => setCouponOpen(true)}>Have a coupon code?</button>
            : <>
              <label htmlFor="g-coupon" className="pg-label">Coupon code</label>
              <div className="pg-pay-row">
                <input id="g-coupon" className="pg-input pg-coupon-input" autoComplete="off" maxLength={20} placeholder="e.g. RSNY50"
                  value={couponCode} onChange={e => { setCouponCode(e.target.value); setCoupon(null); }}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); applyCoupon(); } }} />
                <button type="button" className="act pg-coupon-btn" onClick={applyCoupon}>Apply</button>
              </div>
              {coupon && <span className="pg-ok" role="status"><b>{coupon.code} applied:</b> you pay <b>{coupon.amount}</b> instead of {coupon.full_amount}.</span>}
              {(couponMsg || errs.coupon) && <span className="pg-err" role="alert">{couponMsg || errs.coupon}</span>}
            </>}
        </div>
        <div className="pg-pay-body">
          <div className="pg-qr">
            {PAYMENT.qrImage && <img src={PAYMENT.qrImage} alt={`UPI QR code to pay ${PAYMENT.payeeName}`} width="200" height="200" />}
            {PAYMENT.upiId && <UpiId />}
          </div>
          <ol className="pg-steps">
            <li>Scan the QR with any UPI app{PAYMENT.upiId ? ', or copy the UPI ID and pay to it,' : ''} and pay <b>{price}</b>{PAYMENT.payeeName ? ` to ${PAYMENT.payeeName}` : ''}.</li>
            <li>Copy the <b>UPI transaction ID</b> (UTR, usually 12 digits) from the receipt.</li>
            <li>Paste it below and tap <b>Send my gift</b>.</li>
            <li>Once we've checked your payment, we email the gift to {who}.</li>
          </ol>
        </div>
        <p className="hint">A gift is one month of the digital workbook. By paying you agree to the <Link to="/program-terms" target="_blank">Accelerator program terms</Link> (non-refundable).</p>
        <div className="pg-pay-form">
          <label htmlFor="g-reference" className="pg-label">UPI transaction ID (UTR)</label>
          <div className="pg-pay-row">
            <input id="g-reference" className="pg-input" autoComplete="off" maxLength={30} placeholder="e.g. 412345678901"
              value={ref} onChange={e => { setRef(e.target.value); setErrs(x => ({ ...x, reference: undefined })); }}
              aria-invalid={!!errs.reference} disabled={busy} />
            <button className="btn-primary" disabled={busy}><ICON.gift />{busy ? 'Sending…' : `I've paid ${price}, send my gift`}</button>
          </div>
          {errs.reference && <span className="pg-err" role="alert">{errs.reference}</span>}
        </div>
      </form>

      {gifts?.length > 0 && (
        <section className="panel gift-list" aria-label="Your gifts">
          <h2>Your gifts</h2>
          <ul>
            {gifts.map(g => (
              <li key={g.id}>
                <span><b>{g.recipient_name}</b> · {g.recipient_email}</span>
                <span className={`gift-status s-${g.status}`}>{STATUS[g.status]}
                  {g.status === 'sent' && g.email_sent_at ? ` on ${fmtDate(g.email_sent_at)}` : ''}
                  {g.status === 'redeemed' && g.redeemed_at ? ` on ${fmtDate(g.redeemed_at)}` : ''}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
