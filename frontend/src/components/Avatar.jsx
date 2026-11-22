import { Link } from 'react-router-dom';

// Shows a person's photo, or their initials on their colour.
export default function Avatar({ user, className = 'avatar', style, link = false }) {
  if (!user) return null;
  const inner = user.avatar_url ? <img src={user.avatar_url} alt="" /> : user.initials;
  const props = {
    className,
    'aria-label': user.full_name,
    'data-painted': user.avatar_url ? 'photo' : undefined,
    style: { background: user.avatar_url ? undefined : user.color, textDecoration: 'none', ...style },
  };
  return link ? <Link to={`/u/${user.username}`} {...props}>{inner}</Link> : <span {...props}>{inner}</span>;
}
