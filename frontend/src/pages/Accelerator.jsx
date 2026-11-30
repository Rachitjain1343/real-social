import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../api.js';
import { DOMAINS, DOMAIN_KEYS, ICON } from '../constants.jsx';

// Growth accelerator: hand-picked resources for each domain (added by the admin).
// Academic = learn online; Physical and Social = places near you.

const INTRO = {
  academic: 'Free lectures and courses from top universities and creators, from coding to AI.',
  physical: 'Turfs, gyms, trainers and classes to help you move more.',
  social: 'Cafes, clubs and meetups to spend real time with people.',
};

function savedTab() {
  try { return DOMAIN_KEYS.includes(localStorage.getItem('rs-accel')) ? localStorage.getItem('rs-accel') : 'academic'; } catch { return 'academic'; }
}

export default function Accelerator() {
  const [domain, setDomain] = useState(savedTab);
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [city, setCity] = useState('');
  const [here, setHere] = useState(null);          // {lat, lng}; only kept in memory, never saved
  const [locating, setLocating] = useState(false);
  const [locErr, setLocErr] = useState('');

  const pick = d => { setDomain(d); setCity(''); try { localStorage.setItem('rs-accel', d); } catch { /* ignore */ } };

  useEffect(() => {
    let alive = true;
    setErr('');
    const q = new URLSearchParams({ domain });
    if (city) q.set('city', city);
    if (here) { q.set('lat', here.lat.toFixed(4)); q.set('lng', here.lng.toFixed(4)); }
    api(`/resources/?${q}`).then(d => alive && setData(d)).catch(e => alive && setErr(e.message));
    return () => { alive = false; };
  }, [domain, city, here]);

  const locate = () => {
    setLocErr('');
    if (!navigator.geolocation) { setLocErr('Your browser cannot share your location. Pick a city instead.'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => { setHere({ lat: pos.coords.latitude, lng: pos.coords.longitude }); setCity(''); setLocating(false); },
      () => { setLocErr('Location is off for this site. Pick a city instead.'); setLocating(false); },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 },
    );
  };

  const results = data?.domain === domain ? data.results : [];
  const places = results.filter(r => r.is_place);
  const online = results.filter(r => !r.is_place);
  const DomainIcon = ICON[domain];

  return (
    <div className="ga">
      <header className="ga-head">
        <span className="eyebrow">Growth accelerator</span>
        <h1>Find what helps you grow.</h1>
        <p>Hand-picked, mostly free resources for each part of your life.</p>
      </header>

      <Link to="/program" className="ga-program">
        <ICON.bolt />
        <span><b>Want a personal plan?</b> Join the Accelerator program</span>
        <ICON.arrow />
      </Link>

      <div className="filters ga-tabs" role="tablist" aria-label="Area">
        {DOMAIN_KEYS.map(k => {
          const I = ICON[k];
          return (
            <button key={k} role="tab" className={`chip d-${k}`} aria-selected={domain === k} aria-pressed={domain === k} onClick={() => pick(k)}>
              <I />{DOMAINS[k].name}
            </button>
          );
        })}
      </div>

      <section className={`ga-panel d-${domain}`} role="tabpanel" aria-label={DOMAINS[domain].name}>
        <p className="ga-intro"><DomainIcon />{INTRO[domain]}</p>

        {(domain !== 'academic' || (data?.cities?.length ?? 0) > 0) && (
          <div className="ga-near">
            <button type="button" className="act" onClick={locate} disabled={locating}>
              {locating ? 'Finding you…' : here ? '📍 Sorted by distance · update' : '📍 Use my location'}
            </button>
            {data?.cities?.length > 0 && (
              <label className="ga-city">
                <span>or city</span>
                <select value={city} onChange={e => { setCity(e.target.value); setHere(null); }}>
                  <option value="">All cities</option>
                  {data.cities.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>
            )}
            {here && <button type="button" className="au-link" onClick={() => setHere(null)}>Clear location</button>}
            <span className="hint">Your location is only used to sort this list. It is never saved.</span>
            {locErr && <p className="au-err">{locErr}</p>}
          </div>
        )}

        {err && <p className="au-err">{err}</p>}
        {!data && !err && <p className="empty">Loading…</p>}
        {data && results.length === 0 && (
          <p className="empty">No {DOMAINS[domain].name.toLowerCase()} resources {city ? `in ${city} ` : ''}yet. Check back soon.</p>
        )}

        {places.length > 0 && <ResourceList title={here ? 'Near you' : 'Places'} items={places} />}
        {online.length > 0 && <ResourceList title={domain === 'academic' ? 'Learn online' : 'Online'} items={online} />}
      </section>
    </div>
  );
}

function ResourceList({ title, items }) {
  return (
    <section className="ga-list">
      <h2>{title}</h2>
      <ul>
        {items.map(r => (
          <li key={r.id} className="ga-card">
            <div className="ga-top">
              <span className="ga-kind">{r.kind_label}</span>
              {r.is_free && <span className="ga-free">Free</span>}
              {r.distance_km != null && <span className="ga-dist">{r.distance_km < 1 ? '< 1' : r.distance_km} km away</span>}
            </div>
            <h3>{r.title}</h3>
            {r.provider && <p className="ga-prov">{r.provider}</p>}
            {r.description && <p className="ga-desc">{r.description}</p>}
            {(r.address || r.city) && <p className="ga-where">{[r.address, r.city].filter(Boolean).join(', ')}</p>}
            <a className="btn-primary ga-open" href={r.url} target="_blank" rel="noopener noreferrer">
              {r.is_place ? 'Open in maps / details' : 'Open'} <ICON.arrow />
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
