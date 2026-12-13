/**
 * Pointer handler for `.spotlight` elements: records the cursor position in
 * CSS variables so the border and surface light follow the mouse.
 */
export function trackPointer(event) {
  if (event.pointerType !== 'mouse') return;
  const target = event.currentTarget;
  const { left, top } = target.getBoundingClientRect();
  target.style.setProperty('--mx', event.clientX - left + 'px');
  target.style.setProperty('--my', event.clientY - top + 'px');
}
