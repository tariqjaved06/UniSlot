import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useInView, useReducedMotion, useScroll, useSpring, useTransform } from 'motion/react';
import { Check, Cpu } from 'lucide-react';
import { ease } from '../motion';

const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
const times = ['08:30', '10:00', '11:30', '13:00', '14:30', '16:00'];

// [course, room, department, day index, slot index, length, options left when chosen]
const placements = [
  ['CSC211', 'AB2-CL-4', 'CS', 1, 0, 2, 3],
  ['EEE241', 'AB1-203', 'EE', 0, 0, 1, 4],
  ['PHY201', 'AB1-G05', 'PHY', 2, 1, 1, 5],
  ['CSC101', 'AB2-104', 'CS', 3, 0, 1, 6],
  ['EEE215', 'EE-LAB-2', 'EE', 4, 2, 2, 2],
  ['PHY205', 'AB1-G05', 'PHY', 0, 2, 1, 6],
  ['CSC341', 'AB2-108', 'CS', 2, 3, 1, 7],
  ['ELC210', 'ELC-LAB', 'PHY', 1, 3, 2, 2],
  ['EEE231', 'AB1-203', 'EE', 3, 2, 1, 8],
  ['CSC221', 'AB2-104', 'CS', 0, 4, 1, 9],
  ['MTH104', 'AB1-112', 'EE', 4, 0, 1, 9],
  ['PHY312', 'AB1-G05', 'PHY', 3, 4, 1, 11],
];
const backtrackAt = new Set([5, 9]);
const tick = 620;

function logFor(step) {
  const lines = [];
  for (let index = 0; index < step && index < placements.length; index += 1) {
    const [course, room, , day, slot, , options] = placements[index];
    if (backtrackAt.has(index)) lines.push({ kind: 'warn', text: `${course} · ${days[(day + 2) % 5]} ${times[slot]} clashes · backtrack` });
    lines.push({ kind: 'mrv', text: `MRV → ${course} (${options} options left)` });
    lines.push({ kind: 'ok', text: `assign ${days[day]} ${times[slot]} · ${room}` });
  }
  if (step > placements.length) lines.push({ kind: 'done', text: 'local repair · edge slots reduced' });
  return lines.map((line, id) => ({ ...line, id })).slice(-7);
}

export default function SolverPreview() {
  const frame = useRef(null);
  const inView = useInView(frame, { amount: 0.3 });
  const reduce = useReducedMotion();
  const [step, setStep] = useState(reduce ? placements.length + 1 : 0);
  const [cycle, setCycle] = useState(0);

  // Scroll flattens the tilted board as it reaches the middle of the viewport.
  const { scrollYProgress } = useScroll({ target: frame, offset: ['start end', 'center center'] });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 30, mass: 0.4 });
  const rotateX = useTransform(smooth, [0, 1], [22, 0]);
  const scale = useTransform(smooth, [0, 1], [0.9, 1]);
  const lift = useTransform(smooth, [0, 1], [60, 0]);

  useEffect(() => {
    if (reduce || !inView) return undefined;
    const timer = setInterval(() => setStep(value => value + 1), tick);
    return () => clearInterval(timer);
  }, [inView, reduce]);

  // After a short hold on the finished draft, clear the board and run the search again.
  useEffect(() => {
    if (step > placements.length + 6) {
      setCycle(value => value + 1);
      setStep(0);
    }
  }, [step]);

  const placed = Math.min(step, placements.length);
  const backtracks = [...backtrackAt].filter(index => index < placed).length;
  const done = step > placements.length;
  const log = logFor(step);

  return <motion.figure ref={frame} className="solver-preview" style={reduce ? undefined : { rotateX, scale, y: lift }}
    aria-label="Illustration: the solver places lectures and labs into a weekly grid without clashes">
    <div className="board-chrome" aria-hidden="true">
      <div className="board-bar">
        <span className="board-dots"><i /><i /><i /></span>
        <span className="board-path mono">unislot / solver.run — Spring 2027 draft</span>
        <span className="board-status mono" data-done={done || undefined}>{done ? 'complete' : 'searching'}</span>
      </div>
      <div className="board-body">
        <div className="board-grid">
          <span className="board-corner" />
          {days.map(day => <span className="board-day mono" key={day}>{day}</span>)}
          {times.map((time, slot) => <span className="board-time mono" key={time} style={{ gridRow: slot + 2, gridColumn: 1 }}>{time}</span>)}
          {times.flatMap((_, slot) => days.map((__, day) => <span className="board-cell" key={slot + '-' + day} style={{ gridRow: slot + 2, gridColumn: day + 2 }} />))}
          <AnimatePresence>
            {placements.slice(0, placed).map(([course, room, department, day, slot, length], index) =>
              <motion.span key={cycle + course + index} className="board-session" data-department={department}
                style={{ gridColumn: day + 2, gridRow: `${slot + 2} / span ${length}` }}
                initial={{ opacity: 0, scale: 0.6, filter: 'blur(6px)' }}
                animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                exit={{ opacity: 0, transition: { duration: 0.4 } }}
                transition={{ type: 'spring', stiffness: 380, damping: 26 }}>
                <b className="mono">{course}</b><small className="mono">{room}</small>
              </motion.span>)}
          </AnimatePresence>
          {!done && !reduce && <motion.span className="board-scan" style={{ gridColumn: '2 / -1', gridRow: '2 / -1' }}
            animate={{ y: ['0%', '100%'] }} transition={{ duration: 2.6, repeat: Infinity, ease: 'linear' }} />}
        </div>

        <aside className="board-log">
          <p className="board-log-title mono"><Cpu /> search log</p>
          <ul className="mono">
            <AnimatePresence initial={false} mode="popLayout">
              {log.map(line => <motion.li key={cycle + '-' + line.id} data-kind={line.kind} layout
                initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }}>
                {line.text}
              </motion.li>)}
            </AnimatePresence>
          </ul>
          <dl className="board-stats">
            <div><dt>placed</dt><dd className="mono">{placed}/{placements.length}</dd></div>
            <div><dt>backtracks</dt><dd className="mono">{backtracks}</dd></div>
            <div><dt>clashes</dt><dd className="mono">0</dd></div>
          </dl>
        </aside>
      </div>
    </div>
    <AnimatePresence>
      {done && <motion.div className="board-toast" initial={{ opacity: 0, y: 16, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: 8 }} transition={{ duration: 0.6, ease }} aria-hidden="true">
        <span className="board-toast-icon"><Check /></span>
        <span><strong>Draft ready</strong><small>12 sessions · 0 clashes · 2 backtracks</small></span>
      </motion.div>}
    </AnimatePresence>
  </motion.figure>;
}
