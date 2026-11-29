import { Children, useRef, useState } from 'react';
import { reducedMotion } from '../constants.jsx';

// Swipeable banner: swipe on phones, scroll sideways on trackpads, or use the
// arrows and dots. Built on CSS scroll-snap, so it needs no library.
export default function HeroSlider({ label, children }) {
  const slides = Children.toArray(children);
  const n = slides.length;
  const track = useRef(null);
  const [active, setActive] = useState(0);

  const go = i => {
    const t = track.current;
    if (!t) return;
    const j = (i + n) % n;
    t.scrollTo({ left: j * t.clientWidth, behavior: reducedMotion() ? 'auto' : 'smooth' });
    setActive(j);
  };
  const onScroll = () => {
    const t = track.current;
    if (t && t.clientWidth) setActive(Math.round(t.scrollLeft / t.clientWidth));
  };

  return (
    <section className="hero-slider" aria-roledescription="carousel" aria-label={label}>
      <div className="hero-track" ref={track} onScroll={onScroll}>
        {slides.map((s, i) => (
          <div key={i} className="hero-slide" role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${n}`}>{s}</div>
        ))}
      </div>
      {n > 1 && (
        <div className="hero-nav">
          <button type="button" className="hero-arrow" aria-label="Previous slide" onClick={() => go(active - 1)}>‹</button>
          {slides.map((_, i) => (
            <button key={i} type="button" className="hero-dot" aria-label={`Go to slide ${i + 1}`} aria-current={i === active ? 'true' : undefined} onClick={() => go(i)} />
          ))}
          <button type="button" className="hero-arrow" aria-label="Next slide" onClick={() => go(active + 1)}>›</button>
        </div>
      )}
    </section>
  );
}
