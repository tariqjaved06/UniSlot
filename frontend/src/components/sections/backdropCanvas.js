/**
 * Hero backdrop: a field of timetable "slots" (small dots on a grid) that
 * brighten in a slow travelling wave and near the cursor. Plain 2D canvas,
 * paused when off-screen and drawn once when motion is reduced.
 */
export function createBackdrop(canvas, { reduced = false } = {}) {
  const context = canvas.getContext('2d');
  const gap = 30;
  const pointer = { x: -9999, y: -9999, active: false };
  let width = 0;
  let height = 0;
  let ratio = 1;
  let frame = 0;
  let running = false;
  let start = performance.now();

  function resize() {
    ratio = Math.min(window.devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    if (!running) draw(start);
  }

  function draw(now) {
    const time = (now - start) / 1000;
    context.clearRect(0, 0, width, height);
    const centerX = width / 2;
    const centerY = height * 0.32;
    const reach = Math.max(width, height) * 0.62;
    for (let y = gap / 2; y < height; y += gap) {
      for (let x = gap / 2; x < width; x += gap) {
        const distance = Math.hypot(x - centerX, (y - centerY) * 1.35);
        const vignette = Math.max(0, 1 - distance / reach);
        if (vignette <= 0) continue;
        const wave = (Math.sin(x * 0.011 + y * 0.006 - time * 0.9) + 1) / 2;
        const ripple = (Math.sin(distance * 0.018 - time * 1.4) + 1) / 2;
        let glow = Math.pow(wave * ripple, 3);
        if (pointer.active) glow += Math.max(0, 1 - Math.hypot(x - pointer.x, y - pointer.y) / 170) * 0.85;
        const alpha = vignette * (0.07 + glow * 0.5);
        const size = 1.1 + glow * 1.6;
        context.fillStyle = glow > 0.55 ? `rgba(203, 184, 148, ${alpha})` : `rgba(236, 232, 222, ${alpha})`;
        context.fillRect(x - size / 2, y - size / 2, size, size);
      }
    }
  }

  function loop(now) {
    draw(now);
    frame = requestAnimationFrame(loop);
  }

  function play() {
    if (running || reduced) return;
    running = true;
    frame = requestAnimationFrame(loop);
  }

  function pause() {
    running = false;
    cancelAnimationFrame(frame);
  }

  const observer = new IntersectionObserver(([entry]) => (entry.isIntersecting ? play() : pause()));
  const onMove = event => {
    const bounds = canvas.getBoundingClientRect();
    pointer.x = event.clientX - bounds.left;
    pointer.y = event.clientY - bounds.top;
    pointer.active = event.pointerType === 'mouse';
  };
  const onLeave = () => { pointer.active = false; };

  const host = canvas.closest('section') || canvas.parentElement;
  resize();
  observer.observe(canvas);
  window.addEventListener('resize', resize);
  host.addEventListener('pointermove', onMove);
  host.addEventListener('pointerleave', onLeave);
  start = performance.now();

  return () => {
    pause();
    observer.disconnect();
    window.removeEventListener('resize', resize);
    host.removeEventListener('pointermove', onMove);
    host.removeEventListener('pointerleave', onLeave);
  };
}
