import { Link } from 'react-router-dom';

/** Pill button rendered as a router link, an external link or a <button>. */
export function Button({ to, href, variant = 'primary', size, className = '', children, ...props }) {
  const classes = ['btn', 'btn-' + variant, size && 'btn-' + size, className].filter(Boolean).join(' ');
  if (to) return <Link to={to} className={classes} {...props}>{children}</Link>;
  if (href) return <a href={href} className={classes} {...props}>{children}</a>;
  return <button type="button" className={classes} {...props}>{children}</button>;
}

export function Field({ label, children }) {
  return <label className="field"><span>{label}</span>{children}</label>;
}
