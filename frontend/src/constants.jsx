// Icons, domains and shared helpers, ported from the prototype.

const svg = (props, children) => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>{children}</svg>
);

export const ICON = {
  physical: () => svg({ strokeWidth: 2 }, <path d="M3 12h4l2-5 4 10 2-5h6" />),
  academic: () => svg({ strokeWidth: 2 }, <><path d="M3 5.5c3-1 6-1 9 1 3-2 6-2 9-1V19c-3-1-6-1-9 1-3-2-6-2-9-1z" /><path d="M12 6.5V20" /></>),
  social: () => svg({ strokeWidth: 2 }, <><circle cx="9" cy="12" r="5.5" /><circle cx="15" cy="12" r="5.5" /></>),
  arrow: () => svg({ strokeWidth: 2.2 }, <path d="M5 12h14M13 6l6 6-6 6" />),
  spark: () => svg({ strokeWidth: 2 }, <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5L18 18M6 18l2.5-2.5M15.5 8.5L18 6" />),
  try: () => svg({ strokeWidth: 2 }, <path d="M5 12l4 4 10-10" />),
  ask: () => svg({ strokeWidth: 2 }, <path d="M4 5h16v11H9l-5 4z" />),
  x: () => svg({ strokeWidth: 2.2, width: 18, height: 18 }, <path d="M6 6l12 12M18 6L6 18" />),
  home: () => svg({ strokeWidth: 1.9 }, <path d="M4 10.5L12 4l8 6.5V20h-5v-6h-6v6H4z" />),
  search: () => svg({ strokeWidth: 1.9 }, <><circle cx="11" cy="11" r="7" /><path d="M20 20l-4-4" /></>),
  create: () => svg({ strokeWidth: 1.9 }, <><rect x="3.5" y="3.5" width="17" height="17" rx="5" /><path d="M12 8v8M8 12h8" /></>),
  activity: () => svg({ strokeWidth: 1.9 }, <path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1" />),
  profile: () => svg({ strokeWidth: 1.9 }, <><circle cx="12" cy="8" r="4" /><path d="M4 20c1.5-4 4.5-6 8-6s6.5 2 8 6" /></>),
  bolt: () => svg({ strokeWidth: 1.9 }, <path d="M13 3L5 13.5h6L10 21l8-10.5h-6z" />),
  rocket: () => svg({ strokeWidth: 1.9 }, <><path d="M14 4c3-1 5.5-.5 6 0 .5.5 1 3 0 6l-6 6-6-6z" /><path d="M8 10l-3.5.5L3 13l4 1M14 16l-.5 3.5L11 21l-1-4" /><circle cx="15" cy="9" r="1.6" /><path d="M5.5 18.5c-.5-1.5 0-3 1.5-3.5" /></>),
  camera: () => svg({ strokeWidth: 1.8 }, <><path d="M4 8h3l2-3h6l2 3h3v11H4z" /><circle cx="12" cy="13" r="3.5" /></>),
  gift: () => svg({ strokeWidth: 1.9 }, <><rect x="3.5" y="8" width="17" height="4" rx="1" /><path d="M5 12v8h14v-8M12 8v12" /><path d="M12 8c-1.5-3-5-4-5-1.5S10 8 12 8zM12 8c1.5-3 5-4 5-1.5S14 8 12 8z" /></>),
};

export const Mark = () => (
  <svg className="brand-mark" viewBox="0 0 34 34" aria-hidden="true">
    <circle cx="17" cy="9.5" r="6.5" fill="var(--academic)" />
    <circle cx="10" cy="22" r="6.5" fill="var(--physical)" />
    <circle cx="24" cy="22" r="6.5" fill="var(--social)" />
  </svg>
);

export const DOMAINS = {
  physical: { name: 'Physical', blurb: 'Fitness, sleep, food, health habits', prompt: 'e.g. ran farther, slept better, cooked instead of ordering' },
  academic: { name: 'Academic', blurb: 'Courses, skills, reading, exams, projects', prompt: 'e.g. finished a chapter, cleared a concept, built something' },
  social: { name: 'Social', blurb: 'Family, friends, relationships, how you show up', prompt: 'e.g. called home more, resolved a fight, listened better' },
};
export const DOMAIN_KEYS = Object.keys(DOMAINS);

// Same rule the server enforces: posts are growth, not highlights.
export const HIGHLIGHT_WORDS = /\b(vacation|holiday trip|bought|new phone|outfit|ootd|selfie|party|shopping|haul|got gifted)\b/i;

export const fmtNum = n => (n >= 1000 ? n.toLocaleString('en-IN') : (Math.round(n * 10) / 10).toString());

export function timeAgo(iso) {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'moments';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  if (s < 604800) return `${Math.floor(s / 86400)}d`;
  if (s < 2592000) return `${Math.floor(s / 604800)}w`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

export const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
