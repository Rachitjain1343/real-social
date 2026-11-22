import { useEffect, useRef, useState } from 'react';
import { api, firstError } from '../api.js';
import { DOMAINS, DOMAIN_KEYS, HIGHLIGHT_WORDS, ICON } from '../constants.jsx';
import { shrinkImage } from '../images.js';
import { useToast } from '../toast.jsx';

const EMPTY = { domain: '', title: '', from: '', to: '', span: '', proof: '', did: '', learned: '', nums: '', unit: '' };
const DRAFT_KEY = 'rs-draft';

function loadDraft() {
  try { return { ...EMPTY, ...JSON.parse(localStorage.getItem(DRAFT_KEY) || '{}') }; } catch { return { ...EMPTY }; }
}
const parseNums = s => s.split(/[,\s]+/).map(x => x.replace(/[^\d.-]/g, '')).filter(Boolean).map(Number).filter(n => !Number.isNaN(n));

export default function Composer({ onClose, onPosted }) {
  const toast = useToast();
  const [d, setD] = useState(loadDraft);
  const [photos, setPhotos] = useState({}); // { before: {blob, url}, after: {blob, url} }
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const firstRef = useRef();

  useEffect(() => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* ignore */ } }, [d]);
  useEffect(() => {
    firstRef.current?.focus();
    const esc = e => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', esc);
    return () => document.removeEventListener('keydown', esc);
  }, [onClose]);
  useEffect(() => () => Object.values(photos).forEach(p => URL.revokeObjectURL(p.url)), [photos]);

  const set = k => e => setD(x => ({ ...x, [k]: e.target.value }));
  const text = [d.title, d.did, d.learned].join(' ');
  const flagged = HIGHLIGHT_WORDS.test(text);
  const nums = parseNums(d.nums);
  const checks = [
    { ok: !!d.domain, t: 'Domain picked' },
    { ok: d.title.trim().length >= 8, t: 'Says what grew' },
    { ok: !!(d.from.trim() && d.to.trim()), t: 'Before and now filled' },
    { ok: d.did.trim().length >= 40, t: 'What you did (40+ chars)' },
    { ok: d.learned.trim().length >= 10, t: 'One lesson' },
    { ok: !flagged, t: 'Reads as growth, not a highlight' },
  ];
  const okAll = checks.every(c => c.ok);

  const addPhoto = key => async e => {
    const f = e.target.files?.[0];
    e.target.value = '';
    if (!f) return;
    try {
      const blob = await shrinkImage(f, { max: 1600 });
      setPhotos(p => ({ ...p, [key]: { blob, url: URL.createObjectURL(blob) } }));
    } catch (er) { toast(er.message); }
  };
  const removePhoto = key => setPhotos(p => { const n = { ...p }; delete n[key]; return n; });

  const sample = () => setD({ ...EMPTY, domain: 'social', title: 'Stopped checking my phone while my sister talks to me', from: 'Half-listening', to: 'Full attention, 2 weeks', span: '2 weeks', proof: '14 of 14 evenings', did: 'Phone goes face down the moment she walks in. I repeat back one thing she said before replying.', learned: 'She tells me more when she can tell I am actually there.' });

  const publish = async () => {
    if (!okAll || busy) return;
    setBusy(true); setErr('');
    const fd = new FormData();
    fd.append('domain', d.domain);
    fd.append('title', d.title.trim());
    fd.append('before_value', d.from.trim());
    fd.append('after_value', d.to.trim());
    fd.append('time_taken', d.span.trim());
    fd.append('proof', d.proof.trim());
    fd.append('what_i_did', d.did.trim());
    fd.append('what_i_learned', d.learned.trim());
    if (nums.length >= 2) fd.append('progress', JSON.stringify({ kind: 'line', s: nums.slice(0, 30), unit: d.unit.trim(), x: ['Start', 'Now'] }));
    if (photos.before) fd.append('photo_before', photos.before.blob, 'before.jpg');
    if (photos.after) fd.append('photo_after', photos.after.blob, 'after.jpg');
    try {
      const post = await api('/posts/', { method: 'POST', form: fd });
      try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
      toast(`Posted to your ${DOMAINS[post.domain].name} growth`);
      onPosted(post);
      onClose();
    } catch (e) {
      setErr(firstError(e.data) || e.message);
    }
    setBusy(false);
  };

  return (
    <div className="overlay" onClick={e => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-modal="true" aria-labelledby="c-title">
        <div className="sheet-head"><h2 id="c-title">Share your growth</h2><button className="x" onClick={onClose} aria-label="Close"><ICON.x /></button></div>
        <div className="sheet-body">
          <div className="field">
            <label>Which part of you grew?</label>
            <div className="pick" role="group" aria-label="Domain">
              {DOMAIN_KEYS.map((k, i) => {
                const I = ICON[k];
                return (
                  <button key={k} ref={i === 0 ? firstRef : undefined} type="button" className={`d-${k}`} aria-pressed={d.domain === k}
                    onClick={() => setD(x => ({ ...x, domain: k }))}>
                    <I /><b>{DOMAINS[k].name}</b><span>{DOMAINS[k].blurb}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="field">
            <label htmlFor="f-title">What got better?</label>
            <input id="f-title" maxLength={90} value={d.title} onChange={set('title')}
              placeholder={d.domain ? DOMAINS[d.domain].prompt : 'Pick a domain first, then describe the change'} />
          </div>
          <div className="row3">
            <div className="field"><label htmlFor="f-from">Before</label><input id="f-from" maxLength={32} value={d.from} onChange={set('from')} placeholder="e.g. 0 push-ups" /></div>
            <div className="field"><label htmlFor="f-to">Now</label><input id="f-to" maxLength={32} value={d.to} onChange={set('to')} placeholder="e.g. 15 in a row" /></div>
            <div className="field"><label htmlFor="f-span">How long it took</label><input id="f-span" maxLength={24} value={d.span} onChange={set('span')} placeholder="e.g. 8 weeks" /></div>
          </div>
          <div className="field">
            <label htmlFor="f-did">What did you actually do?</label>
            <textarea id="f-did" maxLength={400} value={d.did} onChange={set('did')} placeholder="The routine, the hard part, what you changed. Someone should be able to copy it." />
          </div>
          <div className="field">
            <label htmlFor="f-learned">One thing you learned</label>
            <input id="f-learned" maxLength={140} value={d.learned} onChange={set('learned')} placeholder="The sentence you'd tell a friend starting out" />
          </div>
          <div className="row3">
            <div className="field"><label htmlFor="f-proof">Proof <span className="hint">(optional)</span></label><input id="f-proof" maxLength={40} value={d.proof} onChange={set('proof')} placeholder="e.g. 19 runs logged" /></div>
            <div className="field"><label htmlFor="f-nums">Your numbers <span className="hint">(optional)</span></label><input id="f-nums" value={d.nums} onChange={set('nums')} placeholder="e.g. 1.2, 2, 3.5, 5" /></div>
            <div className="field"><label htmlFor="f-unit">Unit</label><input id="f-unit" maxLength={16} value={d.unit} onChange={set('unit')} placeholder="e.g. km" /></div>
          </div>
          {nums.length === 1 && <span className="hint">Add at least two numbers to draw a trend line.</span>}
          <div className="field">
            <label>Add photos <span className="hint">(optional)</span></label>
            <div className="ph-slots">
              {[['before', 'Before'], ['after', 'Now']].map(([k, lbl]) => photos[k] ? (
                <div key={k} className="ph-slot has">
                  <img src={photos[k].url} alt={`${lbl} photo`} /><span className="ph-tag">{lbl}</span>
                  <button type="button" className="ph-x" onClick={() => removePhoto(k)} aria-label={`Remove ${lbl.toLowerCase()} photo`}><ICON.x /></button>
                </div>
              ) : (
                <label key={k} className="ph-slot">
                  <ICON.camera /><b>{lbl} photo</b><span>Tap to add</span>
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={addPhoto(k)} />
                </label>
              ))}
            </div>
            <span className="hint">A progress picture, a certificate, a screenshot of your stats. Add one or both.</span>
          </div>
          {flagged && <div className="flag">This sounds more like a highlight than growth. Real Social only shows what changed in you. Try describing the effort and the result instead.</div>}
          {err && <p className="au-err">{err}</p>}
          <div className="check">
            <div style={{ display: 'flex', justifyContent: 'space-between' }}><span className="eyebrow">Growth check</span><span className="eyebrow mono">{checks.filter(c => c.ok).length} of {checks.length}</span></div>
            <ul>{checks.map(c => <li key={c.t} className={c.ok ? 'ok' : ''}><span className="tick" />{c.t}</li>)}</ul>
          </div>
        </div>
        <div className="sheet-foot">
          <span className="hint">{okAll ? `Posts to your ${DOMAINS[d.domain].name} growth` : 'Finish the growth check to post'}</span>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="act" type="button" onClick={sample}>Fill an example</button>
            <button className="btn-primary" type="button" disabled={!okAll || busy} onClick={publish}>{busy ? 'Posting…' : 'Post growth'}</button>
          </div>
        </div>
      </div>
    </div>
  );
}
