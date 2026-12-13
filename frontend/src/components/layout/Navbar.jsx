import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from 'motion/react';
import { ArrowUpRight, Menu, X } from 'lucide-react';
import { Button } from '../ui/Controls';
import { ease } from '../motion';
import Logo from './Logo';
import { setScrollLock } from '../../hooks/useLenis';

export const routes = [['/', 'Overview'], ['/timetable', 'Timetable'], ['/faculty', 'Faculty'], ['/workspace', 'Workspace'], ['/generate', 'Generate'], ['/about', 'About']];

export default function Navbar() {
  const { pathname } = useLocation();
  const { scrollY } = useScroll();
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const [hovered, setHovered] = useState(null);

  useMotionValueEvent(scrollY, 'change', value => setScrolled(value > 24));
  useEffect(() => setOpen(false), [pathname]);
  // Keep the page behind the open phone menu still, and let Escape close it.
  useEffect(() => {
    if (!open) return undefined;
    setScrollLock(true);
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => { setScrollLock(false); window.removeEventListener('keydown', onKey); };
  }, [open]);

  const active = hovered ?? pathname;

  return <motion.header className="site-nav" data-scrolled={scrolled || open || undefined}
    initial={{ y: -24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.9, ease, delay: 0.1 }}>
    <div className="nav-inner">
      <Link className="brand" to="/" aria-label="UniSlot home"><Logo /> <span>UniSlot</span></Link>
      <nav className="nav-links" aria-label="Primary" onMouseLeave={() => setHovered(null)}>
        {routes.map(([to, label]) => <NavLink key={to} to={to} end onMouseEnter={() => setHovered(to)} onFocus={() => setHovered(to)} onBlur={() => setHovered(null)}>
          {active === to && <motion.span className="nav-pill" layoutId="nav-pill" transition={{ type: 'spring', stiffness: 420, damping: 36 }} />}
          <span className="nav-label">{label}</span>
        </NavLink>)}
      </nav>
      <div className="nav-end">
        <Button to="/generate" size="sm" className="nav-cta">Run solver <ArrowUpRight /></Button>
        <button type="button" className="nav-toggle" aria-expanded={open} aria-controls="mobile-nav" aria-label={open ? 'Close menu' : 'Open menu'} onClick={() => setOpen(value => !value)}>
          {open ? <X /> : <Menu />}
        </button>
      </div>
    </div>
    <AnimatePresence>
      {open && <motion.nav id="mobile-nav" className="mobile-nav" aria-label="Mobile"
        initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.45, ease }}>
        {routes.map(([to, label], index) => <motion.div key={to} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 * index + 0.1, duration: 0.5, ease }}>
          <NavLink to={to} end>{label}</NavLink>
        </motion.div>)}
      </motion.nav>}
    </AnimatePresence>
  </motion.header>;
}
