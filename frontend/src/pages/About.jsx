import { useRef } from 'react';
import { Link } from 'react-router-dom';
import { motion, useScroll, useTransform } from 'motion/react';
import { ArrowUpRight, GraduationCap, MapPin, Presentation, School } from 'lucide-react';
import { BlurText, Reveal, Stagger, StaggerItem, ease } from '../components/motion';
import { Button } from '../components/ui/Controls';
import { trackPointer } from '../hooks/usePointerSpotlight';
import campus from '../assets/images/islamabad-campus.jpg';
import library from '../assets/images/library-outside.jpg';

const campusSite = 'https://islamabad.comsats.edu.pk/';

const audiences = [
  { icon: GraduationCap, title: 'For students', body: 'Pick your section to see lecture and lab times, instructors and rooms for the whole week.', to: '/workspace?view=section', cta: 'Open student week' },
  { icon: Presentation, title: 'For faculty', body: 'Choose your name to see when you teach, which sections attend and where each class meets.', to: '/workspace?view=faculty', cta: 'Open faculty week' },
  { icon: School, title: 'For planners', body: 'Generate drafts, roll cohorts into the next term, and review room inventory and program readiness.', to: '/workspace?view=planning', cta: 'Open planning workspace' },
];

const principles = [
  ['Correct by construction', 'Instructor, section and room clashes are hard constraints. The solver never returns a timetable that breaks one.'],
  ['Evidence before assumption', 'Rooms awaiting confirmation, instructor choices and curriculum sources are shown next to every session they affect.'],
  ['Nothing silently replaced', 'A failed search changes nothing. Drafts are saved per term and department set, so earlier results stay available.'],
  ['Readable for everyone', 'Keyboard-navigable grids, reduced-motion support and CSV export of exactly the view on screen.'],
];

function CampusFigure() {
  const figure = useRef(null);
  const { scrollYProgress } = useScroll({ target: figure, offset: ['start end', 'end start'] });
  const inset = useTransform(scrollYProgress, [0, 0.45], ['inset(10% 7% 10% 7% round 28px)', 'inset(0% 0% 0% 0% round 22px)']);
  const scale = useTransform(scrollYProgress, [0, 1], [1.2, 1]);
  return <figure className="about-figure" ref={figure}>
    <motion.div className="about-figure-frame" style={{ clipPath: inset }}>
      <motion.img src={campus} alt="Academic buildings at the COMSATS University Islamabad campus" style={{ scale }} width="1920" height="1080" />
    </motion.div>
    <figcaption><MapPin aria-hidden="true" /> COMSATS University Islamabad · Park Road, Tarlai Kalan</figcaption>
  </figure>;
}

function LibraryStory() {
  const story = useRef(null);
  const { scrollYProgress } = useScroll({ target: story, offset: ['start end', 'end start'] });
  const y = useTransform(scrollYProgress, [0, 1], ['-10%', '10%']);
  return <section className="shell section about-story" ref={story} aria-labelledby="story-title">
    <figure className="about-story-photo">
      <div className="about-story-frame"><motion.img src={library} alt="The Junaid Zaidi Library at COMSATS Islamabad" style={{ y }} loading="lazy" /></div>
      <figcaption><MapPin aria-hidden="true" /> Junaid Zaidi Library</figcaption>
    </figure>
    <div className="about-story-copy">
      <p className="eyebrow">On campus</p>
      <BlurText as="h2" id="story-title" className="display section-title" text={'Built around the way\n*campus actually works.*'} />
      <p className="lede">From the first lecture to the last lab, UniSlot brings the details together in one place — so students know where to be, and faculty can plan the week with confidence.</p>
      <Button to="/timetable">See the teaching week <ArrowUpRight /></Button>
    </div>
  </section>;
}

export default function About() {
  return <>
    <section className="shell about-hero">
      <motion.p className="eyebrow" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease }}>About UniSlot</motion.p>
      <BlurText as="h1" immediate delay={0.1} className="display about-title" text={'A clearer week for\n*everyone on campus.*'} />
      <motion.div className="about-hero-foot" initial={{ opacity: 0, y: 14, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} transition={{ duration: 0.9, ease, delay: 0.6 }}>
        <p className="lede">UniSlot is the timetabling project for the Computer Science, Electrical Engineering and Physics departments at COMSATS University Islamabad — one shared, checked weekly schedule for students, faculty and planners.</p>
        <dl className="about-facts">
          <div><dt>Departments</dt><dd>CS · EE · Physics</dd></div>
          <div><dt>Terms drafted</dt><dd>Spring 2027 – Fall 2028</dd></div>
          <div><dt>Teaching week</dt><dd>Mon – Sat</dd></div>
        </dl>
      </motion.div>
    </section>

    <div className="shell"><CampusFigure /></div>

    <section className="shell section" aria-labelledby="audience-title">
      <div className="section-head">
        <p className="eyebrow">Who it is for</p>
        <BlurText as="h2" id="audience-title" className="display section-title" text={'One timetable,\n*three ways in.*'} />
      </div>
      <Stagger className="audience-grid">
        {audiences.map(({ icon: Icon, title, body, to, cta }) => <StaggerItem key={title}>
          <Link to={to} className="audience-card spotlight" onPointerMove={trackPointer}>
            <span className="audience-card-icon"><Icon aria-hidden="true" /></span>
            <h3>{title}</h3>
            <p>{body}</p>
            <span className="audience-card-cta">{cta} <ArrowUpRight aria-hidden="true" /></span>
          </Link>
        </StaggerItem>)}
      </Stagger>
    </section>

    <section className="shell section principles" aria-labelledby="principles-title">
      <div className="principles-intro">
        <p className="eyebrow">Principles</p>
        <BlurText as="h2" id="principles-title" className="display section-title" text={'What the project\n*holds itself to.*'} />
      </div>
      <ol className="principles-list">
        {principles.map(([title, body], index) => <Reveal as="li" key={title} delay={index * 0.06}>
          <span className="mono">0{index + 1}</span>
          <div><h3>{title}</h3><p>{body}</p></div>
        </Reveal>)}
      </ol>
    </section>

    <LibraryStory />

    <section className="shell section-tight">
      <Reveal className="coverage-note">
        <div>
          <p className="eyebrow">Draft coverage</p>
          <h2 className="display">Confirm before you rely on it.</h2>
        </div>
        <div>
          <p>Drafts cover registered CS, EE and Physics (ELC) cohorts for Spring 2027 through Fall 2028. Fall 2026 is shown from imported source records. Future intakes need confirmed sections and enrolments, and some rooms are still awaiting capacity checks.</p>
          <p>Please confirm times, rooms and instructors with your department before sharing a schedule. Campus photography courtesy of <a href={campusSite} target="_blank" rel="noreferrer">COMSATS University Islamabad</a>.</p>
        </div>
      </Reveal>
    </section>
  </>;
}
