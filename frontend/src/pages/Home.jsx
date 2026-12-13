import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useSpring, useTransform } from 'motion/react';
import { ArrowDown, ArrowRight, ArrowUpRight, Atom, CalendarDays, Cpu, Database, Download, ScanSearch, SlidersHorizontal, Terminal, Users, Zap } from 'lucide-react';
import { BlurText, CountUp, Marquee, Reveal, RotatingWords, Stagger, StaggerItem, ease } from '../components/motion';
import { Button } from '../components/ui/Controls';
import ParticleScene from '../components/sections/ParticleScene';
import SolverPreview from '../components/sections/SolverPreview';
import AlgorithmShowcase from '../components/sections/AlgorithmShowcase';
import { trackPointer } from '../hooks/usePointerSpotlight';
import { departments } from '../lib/api';
import campus from '../assets/images/islamabad-campus-main.jpg';

// Figures from the four saved drafts (docs/reports/instructor-vacancies.md).
const stats = [
  { value: 949, label: 'sessions placed', note: 'Spring 2027 draft' },
  { value: 4, label: 'terms drafted', note: 'SP27 · FA27 · SP28 · FA28' },
  { value: 0, label: 'time clashes', note: 'instructor, section or room' },
  { value: 3, label: 'departments', note: 'CS · EE · Physics' },
];

const courses = ['CSC211 Data Structures', 'EEE241 Signals & Systems', 'PHY201 Electronics', 'CSC101 Programming Fundamentals', 'ELC210 Digital Logic', 'EEE215 Circuit Analysis', 'CSC341 Operating Systems', 'PHY205 Applied Physics', 'MTH104 Calculus', 'CSC221 Algorithms'];

const steps = [
  { icon: Database, name: 'Inputs', title: 'Collect the teaching plan', body: 'Sections and headcounts, course offerings, instructor qualifications, rooms with verified capacity and lab equipment — all from PostgreSQL.' },
  { icon: SlidersHorizontal, name: 'Constraints', title: 'Encode the rules', body: 'No instructor, section or room is booked twice. Labs need consecutive slots in an eligible lab. Saturday ends at 14:30. Room capacity must fit the class.' },
  { icon: Cpu, name: 'Search', title: 'Solve and repair', body: 'A backtracking CSP with MRV, forward checking and least-constraining values places every session, then a local pass trims undesirable edge slots.' },
  { icon: CalendarDays, name: 'Review', title: 'Review and export', body: 'Browse the week by section, instructor or room, open any session for its evidence, check unplaced items, and export a CSV.' },
];

const departmentDetails = {
  PHY: { icon: Atom, text: 'Electronics (ELC) and Physics lectures, with dedicated lab rooms.' },
  CS: { icon: Terminal, text: 'BCS, BSE, BAI, BDS and BCT cohorts across the AB2 computer labs.' },
  EE: { icon: Zap, text: 'Electrical Engineering lectures plus power and electronics labs.' },
};

const workspace = [
  { icon: CalendarDays, title: 'Weekly timetable', body: 'A calm Monday–Saturday grid with filters for section, instructor and room, clash markers and per-session evidence.', to: '/timetable', cta: 'Open timetable', wide: true },
  { icon: Users, title: 'Faculty directory', body: 'Search instructors by name, qualification or course and see their teaching record.', to: '/faculty', cta: 'Browse faculty' },
  { icon: ScanSearch, title: 'Clash review', body: 'Overlaps, unplaced sessions and rooms awaiting confirmation are surfaced before you share.' },
  { icon: Download, title: 'CSV export', body: 'Export exactly the filtered view you are looking at, ready for spreadsheets.' },
];

function Hero() {
  return <section className="hero">
    <ParticleScene />
    <div className="shell hero-copy">
      <motion.p className="hero-badge" initial={{ opacity: 0, y: 10, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.8, ease, delay: 0.15 }}>
        COMSATS University Islamabad <span className="badge-sep" /> <span className="badge-extra">CS · EE · Physics</span>
      </motion.p>
      <BlurText as="h1" immediate delay={0.25} stagger={0.08} className="display hero-title" text="Every lecture, lab and room,">
        <span className="hero-title-rotator"><RotatingWords words={['placed without a clash.', 'solved in seconds.', 'checked against evidence.']} /></span>
      </BlurText>
      <motion.p className="lede hero-lede" initial={{ opacity: 0, y: 14, filter: 'blur(8px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 1, ease, delay: 0.85 }}>
        UniSlot turns a semester's teaching plan into a weekly timetable using constraint-satisfaction search, then lets you review every placement before it is shared.
      </motion.p>
      <motion.div className="action-row hero-actions" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.9, ease, delay: 1.05 }}>
        <Button to="/generate">Generate a timetable <ArrowUpRight /></Button>
        <Button to="/timetable" variant="secondary">View the week <ArrowRight /></Button>
      </motion.div>
    </div>
    <motion.div className="shell hero-stage" initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2, ease, delay: 0.7 }}>
      <SolverPreview />
    </motion.div>
    <a className="scroll-cue" href="#how-it-works"><ArrowDown aria-hidden="true" /> How it works</a>
  </section>;
}

function Process() {
  const section = useRef(null);
  const { scrollYProgress } = useScroll({ target: section, offset: ['start 60%', 'end 70%'] });
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30 });
  return <section id="how-it-works" className="shell section process" ref={section}>
    <div className="process-intro">
      <p className="eyebrow">How it works</p>
      <BlurText as="h2" className="display section-title" text={'From plan to\n*published week.*'} />
      <p className="lede">Four stages, each one inspectable. Nothing is replaced until the solver finds a complete, conflict-free answer.</p>
      <div className="process-meter" aria-hidden="true"><motion.span style={{ scaleY: progress }} /></div>
    </div>
    <ol className="process-steps">
      {steps.map(({ icon: Icon, name, title, body }, index) => <Reveal as="li" key={name} className="process-step" amount={0.5}>
        <span className="process-index mono">0{index + 1}</span>
        <div>
          <p className="process-name"><Icon aria-hidden="true" /> {name}</p>
          <h3>{title}</h3>
          <p>{body}</p>
        </div>
      </Reveal>)}
    </ol>
  </section>;
}

function Campus() {
  const band = useRef(null);
  const { scrollYProgress } = useScroll({ target: band, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['-12%', '12%']);
  const scale = useTransform(scrollYProgress, [0, 0.5, 1], [1.18, 1.08, 1.18]);
  return <section className="campus" ref={band} aria-labelledby="campus-title">
    <motion.img src={campus} alt="" className="campus-photo" style={{ y, scale }} loading="lazy" />
    <div className="campus-shade" />
    <div className="shell campus-inner">
      <p className="eyebrow">Built for one campus</p>
      <BlurText as="h2" id="campus-title" className="display section-title campus-title" text={'Three departments,\n*one shared week.*'} />
      <Stagger className="campus-departments">
        {departments.map(({ id, name }) => {
          const { icon: Icon, text } = departmentDetails[id];
          return <StaggerItem key={id}>
            <Link className="campus-department spotlight" data-department={id} to={'/faculty?department=' + id} onPointerMove={trackPointer}>
              <span className="campus-department-top"><Icon aria-hidden="true" /><ArrowUpRight aria-hidden="true" /></span>
              <h3>{name}</h3>
              <p>{text}</p>
            </Link>
          </StaggerItem>;
        })}
      </Stagger>
    </div>
  </section>;
}

export default function Home() {
  return <>
    <Hero />

    <section className="ticker" aria-label="Courses scheduled by UniSlot">
      <Marquee items={courses} duration={55} />
    </section>

    <section className="shell section stats" aria-label="Draft results">
      <Stagger as="dl" className="stats-grid">
        {stats.map(({ value, label, note }) => <StaggerItem key={label} className="stat">
          <dd className="display"><CountUp value={value} /></dd>
          <dt>{label}<small>{note}</small></dt>
        </StaggerItem>)}
      </Stagger>
    </section>

    <Process />

    <section className="shell section algorithms" aria-labelledby="algorithms-title">
      <div className="section-head">
        <p className="eyebrow">Under the hood</p>
        <BlurText as="h2" id="algorithms-title" className="display section-title" text={'Search algorithms,\n*not guesswork.*'} />
        <p className="lede">The scheduler is a hand-written constraint solver in Python. These are the techniques that keep it fast on nearly a thousand weekly sessions.</p>
      </div>
      <AlgorithmShowcase />
    </section>

    <Campus />

    <section className="shell section workspace-preview" aria-labelledby="workspace-title">
      <div className="section-head">
        <p className="eyebrow">The workspace</p>
        <BlurText as="h2" id="workspace-title" className="display section-title" text={'Review every\n*assignment.*'} />
      </div>
      <Stagger className="bento">
        {workspace.map(({ icon: Icon, title, body, to, cta, wide }) => <StaggerItem as="article" key={title} className={'bento-card spotlight' + (wide ? ' bento-wide' : '')} onPointerMove={trackPointer}>
          <Icon aria-hidden="true" className="bento-icon" />
          {wide && <div className="bento-art" aria-hidden="true">{Array.from({ length: 30 }, (_, index) => <i key={index} data-department={index % 4 === 1 ? ['PHY', 'CS', 'EE'][Math.floor(index / 4) % 3] : undefined} style={{ '--i': index }} />)}</div>}
          <div>
            <h3>{title}</h3>
            <p>{body}</p>
            {to && <Button to={to} variant="secondary" size="sm">{cta} <ArrowRight /></Button>}
          </div>
        </StaggerItem>)}
      </Stagger>
    </section>
  </>;
}
