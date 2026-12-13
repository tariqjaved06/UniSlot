import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowUp, ArrowUpRight } from 'lucide-react';
import { departments } from '../../lib/api';
import { Button } from '../ui/Controls';
import { BlurText } from '../motion';
import Logo from './Logo';

const tools = [['/timetable', 'Weekly timetable'], ['/workspace', 'My week'], ['/faculty', 'Faculty directory'], ['/generate', 'Generate a draft']];

export default function SiteFooter() {
  const footer = useRef(null);
  const { scrollYProgress } = useScroll({ target: footer, offset: ['start end', 'end end'] });
  const rise = useTransform(scrollYProgress, [0.25, 1], ['0.12em', '0em']);
  const fade = useTransform(scrollYProgress, [0.25, 0.9], [0, 1]);

  return <footer className="site-footer" ref={footer}>
    <div className="shell footer-cta">
      <BlurText as="h2" className="display footer-title" text={'Plan the next\nteaching week, *calmly.*'} />
      <div className="footer-cta-side">
        <p className="lede">Generate a draft, review every clash and room note, then export the week you are ready to share.</p>
        <Button to="/generate">Generate a timetable <ArrowUpRight /></Button>
      </div>
    </div>

    <div className="shell footer-columns">
      <div className="footer-brand">
        <Link className="brand" to="/" aria-label="UniSlot home"><Logo /> <span>UniSlot</span></Link>
        <p>Constraint-based timetabling for COMSATS University Islamabad.</p>
      </div>
      <nav aria-label="Scheduling tools"><h3>Workspace</h3><ul>{tools.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}</ul></nav>
      <nav aria-label="Departments"><h3>Departments</h3><ul>{departments.map(({ id, name }) => <li key={id}><Link to={'/faculty?department=' + id}>{name}</Link></li>)}</ul></nav>
      <nav aria-label="Resources"><h3>Resources</h3><ul>
        <li><Link to="/workspace?view=planning">Planning workspace</Link></li>
        <li><Link to="/about">About the project</Link></li>
        <li><a href="/docs">API reference</a></li>
        <li><a href="https://islamabad.comsats.edu.pk/" target="_blank" rel="noreferrer">COMSATS Islamabad <ArrowUpRight aria-hidden="true" /></a></li>
      </ul></nav>
    </div>

    <div className="footer-wordmark" aria-hidden="true">
      <motion.span style={{ y: rise, opacity: fade }}>UniSlot</motion.span>
    </div>

    <div className="shell footer-base">
      <span>© {new Date().getFullYear()} UniSlot · Computer Science, Electrical Engineering &amp; Physics</span>
      <button type="button" className="btn btn-ghost" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}><ArrowUp /> Back to top</button>
    </div>
  </footer>;
}
