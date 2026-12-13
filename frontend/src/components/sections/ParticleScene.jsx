import { useEffect, useRef } from 'react';
import { useReducedMotion } from 'motion/react';
import { createBackdrop } from './backdropCanvas';

/** Decorative animated slot field behind the hero, with two slow drifting light pools. */
export default function ParticleScene() {
  const canvas = useRef(null);
  const reduced = useReducedMotion();
  useEffect(() => createBackdrop(canvas.current, { reduced }), [reduced]);
  return <div className="hero-backdrop" aria-hidden="true">
    <span className="glow glow-a" />
    <span className="glow glow-b" />
    <canvas ref={canvas} />
    <span className="hero-horizon" />
  </div>;
}
