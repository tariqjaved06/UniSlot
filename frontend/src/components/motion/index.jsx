import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, animate, motion, useInView, useReducedMotion } from 'motion/react';

export const ease = [0.22, 1, 0.36, 1];

/* Split "Plan the *whole semester* today" into words, keeping *emphasis* spans
   and "\n" line breaks, so each word can animate on its own. */
function tokenize(text) {
  const tokens = [];
  let emphasis = false;
  for (const line of text.split('\n')) {
    if (tokens.length) tokens.push({ br: true });
    for (const raw of line.split(' ').filter(Boolean)) {
      const opens = raw.startsWith('*');
      const closes = raw.endsWith('*') && (raw.length > 1 || !opens);
      if (opens) emphasis = true;
      tokens.push({ text: raw.replaceAll('*', ''), em: emphasis });
      if (closes) emphasis = false;
    }
  }
  return tokens;
}

const wordVariants = {
  hidden: { opacity: 0, y: '0.35em', filter: 'blur(12px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.95, ease } },
};

/** Headline whose words resolve out of a blur, one after another. */
export function BlurText({ text, as = 'h1', className, delay = 0, stagger = 0.07, immediate = false, children, ...props }) {
  const Tag = motion[as];
  const tokens = tokenize(text);
  const trigger = immediate
    ? { initial: 'hidden', animate: 'show' }
    : { initial: 'hidden', whileInView: 'show', viewport: { once: true, amount: 0.5 } };
  return <Tag className={className} {...trigger} {...props}
    variants={{ hidden: {}, show: { transition: { staggerChildren: stagger, delayChildren: delay } } }}>
    <span className="sr-only">{text.replaceAll('*', '').replaceAll('\n', ' ')}</span>
    <span aria-hidden="true">
      {tokens.map((token, index) => token.br
        ? <br key={index} />
        : <span key={index}>
          <motion.span className="word" variants={wordVariants}>{token.em ? <em>{token.text}</em> : token.text}</motion.span>{' '}
        </span>)}
    </span>
    {children}
  </Tag>;
}

/** Cycles through phrases with a soft blur cross-fade. */
export function RotatingWords({ words, interval = 2800, className = '' }) {
  const [index, setIndex] = useState(0);
  const reduce = useReducedMotion();
  useEffect(() => {
    if (reduce) return undefined;
    const timer = setInterval(() => setIndex(value => (value + 1) % words.length), interval);
    return () => clearInterval(timer);
  }, [words.length, interval, reduce]);
  return <span className={'rotator ' + className}>
    <span className="sr-only">{words.join(', ')}</span>
    <AnimatePresence mode="wait" initial={false}>
      <motion.span key={index} className="rotator-word gold-text" aria-hidden="true"
        initial={{ opacity: 0, y: '0.45em', filter: 'blur(10px)' }}
        animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
        exit={{ opacity: 0, y: '-0.45em', filter: 'blur(10px)' }}
        transition={{ duration: 0.6, ease }}>
        {words[index]}
      </motion.span>
    </AnimatePresence>
  </span>;
}

/** Fades and un-blurs its children the first time they scroll into view. */
export function Reveal({ as = 'div', children, delay = 0, y = 28, amount = 0.2, ...props }) {
  const Tag = motion[as];
  return <Tag initial={{ opacity: 0, y, filter: 'blur(8px)' }}
    whileInView={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
    viewport={{ once: true, amount }} transition={{ duration: 0.9, delay, ease }} {...props}>
    {children}
  </Tag>;
}

/** Container that staggers any <StaggerItem> children into view. */
export function Stagger({ as = 'div', children, stagger = 0.08, delay = 0, amount = 0.15, ...props }) {
  const Tag = motion[as];
  return <Tag initial="hidden" whileInView="show" viewport={{ once: true, amount }}
    variants={{ hidden: {}, show: { transition: { staggerChildren: stagger, delayChildren: delay } } }} {...props}>
    {children}
  </Tag>;
}

export const itemVariants = {
  hidden: { opacity: 0, y: 24, filter: 'blur(6px)' },
  show: { opacity: 1, y: 0, filter: 'blur(0px)', transition: { duration: 0.8, ease } },
};

export function StaggerItem({ as = 'div', children, ...props }) {
  const Tag = motion[as];
  return <Tag variants={itemVariants} {...props}>{children}</Tag>;
}

/** Counts from zero once visible. Screen readers get the final value directly. */
export function CountUp({ value, duration = 1.8, suffix = '' }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: '0px 0px -10% 0px' });
  const reduce = useReducedMotion();
  useEffect(() => {
    if (!inView || !ref.current) return undefined;
    const write = number => { if (ref.current) ref.current.textContent = Math.round(number).toLocaleString() + suffix; };
    if (reduce) { write(value); return undefined; }
    const controls = animate(0, value, { duration, ease, onUpdate: write });
    return () => controls.stop();
  }, [inView, value, duration, suffix, reduce]);
  return <><span ref={ref} aria-hidden="true">0{suffix}</span><span className="sr-only">{value.toLocaleString() + suffix}</span></>;
}

/** Endless horizontal ticker. Two copies of the list keep the loop seamless. */
export function Marquee({ items, duration = 45, reverse = false, label }) {
  return <div className="marquee" style={{ '--duration': duration + 's' }} data-reverse={reverse || undefined} aria-label={label} role={label ? 'region' : undefined}>
    <div className="marquee-track">
      {[0, 1].map(copy => <ul key={copy} aria-hidden={copy === 1 || undefined}>
        {items.map(item => <li key={item}>{item}</li>)}
      </ul>)}
    </div>
  </div>;
}
