import { useEffect } from 'react';
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

let instance = null;

/** Inertial smooth scrolling. Skipped entirely when the user prefers reduced motion. */
export function useLenis() {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const lenis = new Lenis({ lerp: 0.11, wheelMultiplier: 0.95 });
    instance = lenis;
    let frame = requestAnimationFrame(function loop(time) {
      lenis.raf(time);
      frame = requestAnimationFrame(loop);
    });
    return () => {
      cancelAnimationFrame(frame);
      lenis.destroy();
      instance = null;
    };
  }, []);
}

export function scrollToTop() {
  if (instance) instance.scrollTo(0, { immediate: true, force: true });
  else window.scrollTo({ top: 0, behavior: 'instant' });
}

/** Freeze page scrolling while an overlay (such as a side panel) is open. */
export function setScrollLock(locked) {
  if (instance) { if (locked) instance.stop(); else instance.start(); }
  document.documentElement.style.overflow = locked ? 'hidden' : '';
}
