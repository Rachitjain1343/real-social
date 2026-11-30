import { marked } from 'marked';
import { useEffect, useMemo } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { fillDetails } from '../legal/details.js';
import privacyMd from '../legal/privacy.md?raw';
import programTermsMd from '../legal/program-terms.md?raw';
import termsMd from '../legal/terms.md?raw';

const PAGES = {
  privacy: { title: 'Privacy Policy', md: privacyMd },
  terms: { title: 'Terms of Service', md: termsMd },
  'program-terms': { title: 'Accelerator Program Terms', md: programTermsMd },
};

// Public page (no login needed) showing the Privacy Policy or Terms of Service.
// The text lives in src/legal/*.md; personal details come from src/legal/details.js.
export default function Legal({ page }) {
  const { title, md } = PAGES[page];
  const nav = useNavigate();
  // Our own Markdown files, so rendering them as HTML is safe.
  const html = useMemo(() => marked.parse(fillDetails(md)), [md]);

  useEffect(() => {
    document.title = `${title} · Real Social`;
    window.scrollTo(0, 0);
    return () => { document.title = 'Real Social'; };
  }, [title]);

  // Links like /privacy inside the text: switch page without reloading the app
  const onClick = e => {
    const a = e.target.closest('a');
    const href = a?.getAttribute('href') || '';
    if (href.startsWith('/') && !e.metaKey && !e.ctrlKey) { e.preventDefault(); nav(href); }
  };

  return (
    <div className="legal">
      <Link to="/" className="legal-back">← Real Social</Link>
      <article className="legal-body" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
      <footer className="legal-foot"><LegalLinks /></footer>
    </div>
  );
}

export function LegalLinks({ prefix }) {
  return (
    <p className="legal-links">
      {prefix}<Link to="/terms">Terms of Service</Link> · <Link to="/privacy">Privacy Policy</Link>
    </p>
  );
}
