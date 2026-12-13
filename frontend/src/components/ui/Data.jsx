import { motion } from 'motion/react';
import { CountUp, ease } from '../motion';

/** Row of headline numbers. Numeric values count up; strings render as given. */
export function Metrics({ items }) {
  return <dl className="metric-row">
    {items.map(({ label, value, detail, alert }, index) => <motion.div className="metric" key={label} data-alert={alert || undefined}
      initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6, ease, delay: index * 0.06 }}>
      <dt>{label}</dt>
      <dd className="display">{typeof value === 'number' ? <CountUp value={value} duration={1.1} /> : value}</dd>
      {detail && <small>{detail}</small>}
    </motion.div>)}
  </dl>;
}

/** Pill-style single choice control with a sliding highlight. `id` must be unique on the page. */
export function Segmented({ label, options, value, onChange, id, className = '' }) {
  return <div className={'segmented ' + className} role="group" aria-label={label}>
    {options.map(([option, text]) => <button type="button" key={option} aria-pressed={value === option} onClick={() => onChange(option)}>
      {value === option && <motion.span className="segmented-pill" layoutId={id} transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
      <span>{text}</span>
    </button>)}
  </div>;
}

export function SampleTag({ source }) {
  return source === 'sample' ? <span className="tag">Sample data</span> : null;
}
