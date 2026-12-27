import { useEffect, useState } from 'react';
import { api, firstError } from '../api.js';
import { shrinkImage } from '../images.js';
import './Dates.css';

const categories = {
  social: ['Social', 'Movie, coffee, or a museum visit'],
  academic: ['Academic', 'Discuss a book or a philosophy topic'],
  physical: ['Adventure', 'Trek, run, or play a sport'],
};

function errorMessage(error) {
  return firstError(error.data) || error.message;
}

function DateChat({ planId }) {
  const [messages, setMessages] = useState([]);
  const [body, setBody] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const path = `/dates/${planId}/messages/`;

  useEffect(() => {
    let active = true;
    async function refresh() {
      try {
        const data = await api(path);
        if (active) setMessages(data);
      } catch (err) {
        if (active) setError(errorMessage(err));
      }
    }
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => { active = false; clearInterval(timer); };
  }, [path]);

  async function send(event) {
    event.preventDefault();
    if (sending || !body.trim()) return;
    setSending(true);
    setError('');
    try {
      const message = await api(path, { method: 'POST', body: { body } });
      setMessages(current => current.some(item => item.id === message.id) ? current : [...current, message]);
      setBody('');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSending(false);
    }
  }

  return <section className="date-chat" aria-label="Private chat">
    <h3>Private chat</h3>
    <div className="date-messages" role="log" aria-label="Messages">
      {messages.map(message => <div key={message.id}><strong>@{message.sender}</strong><p>{message.body}</p></div>)}
    </div>
    <form onSubmit={send} className="date-form">
      <label className="field">Message
        <textarea value={body} onChange={event => setBody(event.target.value)} maxLength={1000}
          placeholder="Coordinate plans or share contact details" required />
      </label>
      {error && <p role="alert">{error}</p>}
      <button type="submit" className="btn-primary" disabled={sending || !body.trim()}>Send</button>
    </form>
  </section>;
}

export default function Dates() {
  const [plans, setPlans] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [category, setCategory] = useState('social');
  const [busy, setBusy] = useState(false);
  const [chat, setChat] = useState(null);

  async function loadPlans() {
    const data = await api('/dates/');
    setPlans(data.results ?? data);
  }

  useEffect(() => {
    loadPlans().catch(err => setError(errorMessage(err))).finally(() => setLoading(false));
  }, []);

  async function change(action) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
      await loadPlans();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  function publish(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const startsAt = new Date(`${fields.get('date')}T${fields.get('time')}`);
    if (!Number.isFinite(startsAt.getTime()) || startsAt <= new Date()) {
      setError('Choose a future date and time.');
      return;
    }
    change(async () => {
      const photo = fields.get('photo');
      const formData = new FormData();
      formData.set('category', category);
      formData.set('activity', fields.get('activity'));
      formData.set('place', fields.get('place'));
      formData.set('starts_at', startsAt.toISOString());
      if (photo?.size) formData.set('photo', await shrinkImage(photo, { max: 1600 }), 'date.jpg');
      await api('/dates/', { method: 'POST', form: formData });
      form.reset();
      setCategory('social');
    });
  }

  return <div className="dates-page">
    <h1>Dates</h1>
    <form className="panel date-form" onSubmit={publish}>
      <h2>Post a date</h2>
      <label className="field">Type
        <select value={category} onChange={event => setCategory(event.target.value)}>
          {Object.entries(categories).map(([key, [name]]) => <option key={key} value={key}>{name}</option>)}
        </select>
      </label>
      <label className="field">Activity
        <input name="activity" required maxLength={120} placeholder={categories[category][1]} />
      </label>
      <label className="field">Place
        <input name="place" required maxLength={160} placeholder="Venue or meeting point" />
      </label>
      <div className="date-time-fields">
        <label className="field">Date<input type="date" name="date" required /></label>
        <label className="field">Time<input type="time" name="time" required /></label>
      </div>
      <label className="field">Photo (optional)
        <input type="file" name="photo" accept="image/jpeg,image/png,image/webp" />
      </label>
      <button type="submit" className="btn-primary" disabled={busy}>Post date</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <h2>Date plans</h2>
    {loading && <p role="status">Loading dates?</p>}
    {!loading && !error && plans.length === 0 && <p>No dates have been posted yet.</p>}
    {plans.map(plan => <article className="panel date-plan" key={plan.id}>
      <span className="eyebrow">{categories[plan.category][0]} ? @{plan.host}</span>
      <h3>{plan.activity}</h3>
      {plan.photo_url && <img className="date-photo" src={plan.photo_url} alt="" loading="lazy" />}
      <p>{plan.place}</p>
      <p><time dateTime={plan.starts_at}>{new Date(plan.starts_at).toLocaleString([], {
        dateStyle: 'medium', timeStyle: 'short',
      })}</time></p>
      {plan.can_request && <button type="button" className="btn-primary" disabled={busy} onClick={() =>
        change(() => api(`/dates/${plan.id}/interest/`, { method: plan.interested ? 'DELETE' : 'POST' }))
      }>{plan.interested ? 'Withdraw interest' : 'Interested'}</button>}
      {plan.accepted && <p>Date agreed</p>}
      {plan.requests.map(request => <div className="date-request" key={request.id}>
        <span>@{request.username} is interested</span>
        <button type="button" className="btn-primary" disabled={busy} onClick={() =>
          change(() => api(`/dates/${plan.id}/accept/${request.id}/`, { method: 'POST' }))
        }>Accept</button>
      </div>)}
      {plan.can_chat && <button type="button" className="btn-primary" aria-expanded={chat === plan.id}
        onClick={() => setChat(chat === plan.id ? null : plan.id)}>
        {chat === plan.id ? 'Close chat' : 'Private chat'}
      </button>}
      {chat === plan.id && plan.can_chat && <DateChat key={plan.id} planId={plan.id} />}
    </article>)}
  </div>;
}
