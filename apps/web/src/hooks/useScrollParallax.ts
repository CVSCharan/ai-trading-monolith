// useScrollParallax (Y-axis) — returns the scroll container's scrollTop so
// stacked "windows" can drift at different speeds. rAF-throttled, passive
// listener, and a no-op under prefers-reduced-motion so nothing moves for
// users who asked for stillness.

import { useEffect, useRef, useState } from 'react';

export function useScrollParallax(enabled = true): { ref: React.RefObject<HTMLDivElement>; scrollTop: number } {
  const ref = useRef<HTMLDivElement | null>(null);
  const [scrollTop, setScrollTop] = useState(0);
  const frame = useRef(0);

  useEffect(() => {
    const node = ref.current?.closest('[data-parallax-scroll]') as HTMLElement | null;
    const el = node ?? ref.current;
    if (!el || !enabled) return;

    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (reduced) return;

    const onScroll = () => {
      cancelAnimationFrame(frame.current);
      frame.current = requestAnimationFrame(() => setScrollTop(el.scrollTop));
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => {
      el.removeEventListener('scroll', onScroll);
      cancelAnimationFrame(frame.current);
    };
  }, [enabled]);

  return { ref, scrollTop };
}
