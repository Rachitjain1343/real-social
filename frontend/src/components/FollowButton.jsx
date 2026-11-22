import { useState } from 'react';
import { api } from '../api.js';
import { useToast } from '../toast.jsx';

export default function FollowButton({ person, onChange }) {
  const toast = useToast();
  const [on, setOn] = useState(person.is_following);
  const [busy, setBusy] = useState(false);
  const click = async () => {
    setBusy(true);
    try {
      const r = await api(`/users/${person.username}/follow/`, { method: on ? 'DELETE' : 'POST' });
      setOn(r.following);
      toast(r.following ? `Following ${person.full_name}. Their growth now shows in your feed.` : `Unfollowed ${person.full_name}. Their posts left your feed.`);
      onChange?.(r);
    } catch (e) { toast(e.message); }
    setBusy(false);
  };
  return (
    <button className={`follow${on ? ' on' : ''}`} aria-pressed={on} onClick={click} disabled={busy}>
      {on ? 'Following' : 'Follow'}
    </button>
  );
}
