import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowRight, Check, Play, RotateCcw, Square } from 'lucide-react';
import { Button } from '../components/ui/Controls';
import { CountUp, ease } from '../components/motion';
import WorkspaceHeader from '../components/sections/WorkspaceHeader';
import { departments, generateTimetable } from '../lib/api';
import { findClashes } from '../lib/schedule';

const departmentNotes = {
  PHY: 'BPH cohorts and the ELC electronics programme, including lab rotations.',
  CS: 'BCS, BSE and BAI cohorts with computer-lab sessions.',
  EE: 'BEE cohorts with electrical, electronics and power labs.',
};
const rules = [
  ['hard', 'No double booking', 'An instructor, student section or room is used at most once per period.'],
  ['hard', 'Eligible rooms only', 'Capacity must fit the class. Labs take consecutive periods in a lab approved for that course.'],
  ['hard', 'Availability respected', 'Blocked instructor and room periods are removed from every candidate placement.'],
  ['hard', 'Subject limits', 'At most two subjects with multi-section cohorts, three with single-section cohorts.'],
  ['soft', 'Saturday hours', 'Saturday teaching runs 08:30–14:30.'],
  ['soft', 'Comfortable days', 'Edge-of-day and lunch-hour periods are avoided where possible.'],
];
const phases = [
  ['Load', 'Sections, offerings, instructors and rooms'],
  ['Domains', 'Candidate placements built for every session'],
  ['MRV search', 'Most constrained session placed first'],
  ['Forward check', 'Clashing options pruned after each placement'],
  ['Repair', 'Relocation chains for anything left unplaced'],
  ['Save', 'Draft stored for review'],
];
const boardSize = { columns: 6, rows: 5 };

/** Little board that fills while the solver runs: placements land, the odd one backtracks. */
function SolvingBoard({ selected }) {
  const [cells, setCells] = useState(() => Array(boardSize.columns * boardSize.rows).fill(null));
  useEffect(() => {
    const timer = setInterval(() => setCells(previous => {
      const empty = previous.flatMap((cell, index) => cell ? [] : [index]);
      if (!empty.length) return previous.map(() => null);
      const next = previous.map(cell => cell === 'clash' ? null : cell);
      const index = empty[Math.floor(Math.random() * empty.length)];
      next[index] = Math.random() < 0.12 ? 'clash' : selected[Math.floor(Math.random() * selected.length)];
      return next;
    }), 170);
    return () => clearInterval(timer);
  }, [selected]);
  return <div className="gen-board" aria-hidden="true" style={{ gridTemplateColumns: `repeat(${boardSize.columns}, 1fr)` }}>
    {cells.map((cell, index) => <span key={index} className="gen-board-cell" data-state={cell === 'clash' ? 'clash' : cell ? 'placed' : undefined}
      data-department={cell && cell !== 'clash' ? cell : undefined} />)}
  </div>;
}

function Elapsed() {
  const [tenths, setTenths] = useState(0);
  useEffect(() => {
    const started = performance.now();
    const timer = setInterval(() => setTenths(Math.floor((performance.now() - started) / 100)), 100);
    return () => clearInterval(timer);
  }, []);
  return <span className="mono">{(tenths / 10).toFixed(1)} s</span>;
}

function Running({ selected, onStop }) {
  const [phase, setPhase] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setPhase(value => Math.min(value + 1, phases.length - 1)), 1300);
    return () => clearInterval(timer);
  }, []);
  return <div className="gen-running" role="status" aria-live="polite">
    <div className="gen-running-head"><span className="gen-live"><span className="loader-dot" /> Solving</span><Elapsed /></div>
    <SolvingBoard selected={selected} />
    <ol className="gen-phases">{phases.map(([name, detail], index) => <li key={name} data-state={index < phase ? 'done' : index === phase ? 'active' : undefined}>
      <span className="gen-phase-mark">{index < phase ? <Check aria-hidden="true" /> : index + 1}</span>
      <div><strong>{name}</strong><small>{detail}</small></div>
    </li>)}</ol>
    <p className="sr-only">{phases[phase][0]}: {phases[phase][1]}</p>
    <Button variant="ghost" onClick={onStop}><Square /> Stop waiting</Button>
  </div>;
}

function PlacementRing({ placed, total }) {
  const share = total ? placed / total : 1;
  return <div className="gen-ring">
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <circle cx="60" cy="60" r="52" className="gen-ring-track" />
      <motion.circle cx="60" cy="60" r="52" className="gen-ring-value" initial={{ pathLength: 0 }} animate={{ pathLength: share }} transition={{ duration: 1.4, ease, delay: 0.2 }} />
    </svg>
    <div><strong className="display"><CountUp value={Math.round(share * 100)} duration={1.4} suffix="%" /></strong><small>placed</small></div>
  </div>;
}

function Results({ result, stale, onReset }) {
  const clashes = findClashes(result.sessions);
  const unplaced = result.unscheduled?.length ?? 0;
  const total = result.sessions.length + unplaced;
  const clean = !clashes.length && !unplaced;

  return <div className="gen-results">
    <div className="gen-results-head">
      <PlacementRing placed={result.sessions.length} total={total} />
      <div>
        <span className="tag">{result.source === 'sample' ? 'Sample run' : 'Saved draft'} · {result.term}</span>
        <h3 className="display">{clean ? 'Clash-free draft ready.' : 'Draft ready to review.'}</h3>
        <p>{result.sessions.length} of {total} sessions placed{result.search_stats ? ` in ${result.search_stats.seconds.toFixed(2)} s` : ''}.</p>
      </div>
    </div>
    {stale && <p className="notice">The settings have changed since this run. Run the solver again to apply them.</p>}
    <dl className="gen-stats">
      <div><dt>Sessions</dt><dd className="display"><CountUp value={result.sessions.length} duration={1.1} /></dd></div>
      <div data-alert={clashes.length > 0 || undefined}><dt>Clashes</dt><dd className="display"><CountUp value={clashes.length} duration={0.8} /></dd></div>
      <div data-alert={unplaced > 0 || undefined}><dt>Unplaced</dt><dd className="display"><CountUp value={unplaced} duration={0.8} /></dd></div>
      {result.search_stats && (result.search_stats.relocations != null
        ? <div title={`${result.search_stats.nodes ?? 0} repair nodes · ${result.search_stats.backtracks ?? 0} backtracks · ${result.search_stats.restarts ?? 0} restarts`}><dt>Relocated</dt><dd className="display"><CountUp value={result.search_stats.relocations} duration={0.8} /></dd></div>
        : <div><dt>Backtracks</dt><dd className="display"><CountUp value={result.search_stats.backtracks ?? 0} duration={0.8} /></dd></div>)}
    </dl>
    {clashes.length
      ? <ul className="conflict-list">{clashes.map(clash => <li key={clash.ids.join()}><AlertTriangle aria-hidden="true" />{clash.description}</li>)}</ul>
      : <p className="ok-line"><Check aria-hidden="true" /> No overlapping sessions detected.</p>}
    {!!unplaced && <details className="notice"><summary>Unplaced sessions ({unplaced})</summary><ul className="warning-list">{result.unscheduled.map(session =>
      <li key={session.offering_id + '-' + session.session_no}><code>{session.course_code}</code> {session.component} · {session.sections.join(', ')} · {session.reason}</li>)}</ul></details>}
    {!!result.elective_reservations?.length && <details className="notice"><summary>Reserved electives pending coverage ({result.elective_reservations.length})</summary>
      <ul className="warning-list">{result.elective_reservations.map(slot =>
        <li key={slot.section_code + slot.label}>{slot.section_code} · {slot.label} · {slot.reasons.join(', ')}</li>)}</ul></details>}
    {!!result.curriculum_review_sections?.length && <details className="notice"><summary>Sections using published curriculum ({result.curriculum_review_sections.length})</summary>
      <p>Confirm term allocations, elective choices and exemptions for {result.curriculum_review_sections.map(section => section.section_code).join(', ')}.</p></details>}
    {!!result.missing_sections?.length && <details className="notice"><summary>Sections without course data ({result.missing_sections.length})</summary>
      <p>{result.missing_sections.map(section => section.section_code).join(', ')}</p></details>}
    {!!result.instructor_vacancies && <p className="notice">{result.instructor_vacancies} scheduled sessions need an instructor.</p>}
    {!!result.warnings?.length && <details className="notice"><summary>Input warnings ({result.warnings.length})</summary>
      <ul className="warning-list">{result.warnings.map(warning => <li key={warning}>{warning}</li>)}</ul></details>}
    <div className="action-row">
      <Button to={'/timetable?' + new URLSearchParams({ term: result.term })}>Open in timetable <ArrowRight /></Button>
      <Button variant="secondary" onClick={onReset}><RotateCcw /> New run</Button>
    </div>
  </div>;
}

function Step({ number, title, children, aside }) {
  return <motion.section className="gen-step" initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true, margin: '-60px' }} transition={{ duration: 0.7, ease }}>
    <header><span className="gen-step-number mono">{number}</span><h2 className="display">{title}</h2>{aside}</header>
    {children}
  </motion.section>;
}

export default function Generate({ terms, termsError, onResult }) {
  const [chosenTerm, setChosenTerm] = useState('');
  const [selected, setSelected] = useState(['PHY']);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [ranWith, setRanWith] = useState('');
  const [error, setError] = useState('');
  const task = useRef(null);
  const panel = useRef(null);
  const term = chosenTerm || terms?.[0] || '';
  const config = term + '|' + [...selected].sort().join();
  const ordered = departments.filter(item => selected.includes(item.id));

  useEffect(() => () => task.current?.abort(), []);

  function toggle(id) {
    setSelected(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id]);
  }

  async function run() {
    if (task.current || !term || !selected.length) return;
    const controller = new AbortController();
    task.current = controller;
    setResult(null);
    setError('');
    setBusy(true);
    if (panel.current && panel.current.getBoundingClientRect().top < 0) panel.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    try {
      const schedule = await generateTimetable(term, selected, controller.signal);
      if (controller.signal.aborted) return;
      setResult(schedule);
      setRanWith(config);
      onResult(schedule);
    } catch (problem) {
      if (!controller.signal.aborted) setError(problem.message);
    } finally {
      if (task.current === controller) { task.current = null; setBusy(false); }
    }
  }

  function stop() {
    task.current?.abort();
    task.current = null;
    setBusy(false);
  }

  const state = busy ? 'running' : result ? 'done' : 'idle';

  return <section className="shell workspace">
    <WorkspaceHeader eyebrow="Generate" title={'Run the *solver.*'}>
      Choose a term and departments, check the rules, then run the constraint solver. The draft is saved and opens on the timetable page.
    </WorkspaceHeader>

    <div className="gen-layout">
      <div className="gen-config">
        <Step number="01" title="Teaching term">
          {termsError && <p role="alert" className="notice">{termsError}</p>}
          {!terms && !termsError && <p role="status" className="hint">Loading teaching terms…</p>}
          {terms?.length === 0 && <p className="hint">No upcoming terms are available.</p>}
          <div className="gen-terms" role="radiogroup" aria-label="Teaching term">
            {terms?.map((item, index) => {
              const [season, year] = item.split(' ');
              return <button type="button" role="radio" aria-checked={item === term} key={item} disabled={busy} onClick={() => setChosenTerm(item)}>
                {item === term && <motion.span className="gen-term-pill" layoutId="gen-term" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
                <span className="mono">{index === 0 ? 'Next term' : season}</span><strong className="display">{season} <em>{year}</em></strong>
              </button>;
            })}
          </div>
        </Step>

        <Step number="02" title="Departments" aside={<button type="button" className="text-button" disabled={busy}
          onClick={() => setSelected(selected.length === departments.length ? [] : departments.map(item => item.id))}>{selected.length === departments.length ? 'Clear all' : 'Select all'}</button>}>
          <div className="gen-departments">{departments.map(({ id, name }) => {
            const on = selected.includes(id);
            return <label key={id} data-department={id} data-checked={on || undefined}>
              <input type="checkbox" checked={on} disabled={busy} onChange={() => toggle(id)} />
              <span className="gen-department-top"><span className="mono">{id}</span><span className="check-box" aria-hidden="true"><Check /></span></span>
              <strong>{name}</strong>
              <small>{departmentNotes[id]}</small>
            </label>;
          })}</div>
          {!selected.length && <p className="hint">Choose at least one department.</p>}
        </Step>

        <Step number="03" title="Rules it enforces">
          <ul className="gen-rules">{rules.map(([kind, title, description]) => <li key={title}>
            <span className="gen-rule-kind mono" data-kind={kind}>{kind === 'hard' ? 'Always' : 'Preferred'}</span>
            <div><strong>{title}</strong><p>{description}</p></div>
          </li>)}</ul>
        </Step>
      </div>

      <motion.aside ref={panel} className="panel gen-console" data-state={state} aria-labelledby="gen-console-title" data-lenis-prevent
        initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.5 }}>
        <p className="eyebrow" id="gen-console-title">{state === 'running' ? 'Solver running' : state === 'done' ? 'Run report' : 'Ready to run'}</p>
        <AnimatePresence mode="wait">
          <motion.div key={state} initial={{ opacity: 0, y: 12, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }} exit={{ opacity: 0, y: -8, filter: 'blur(6px)' }} transition={{ duration: 0.45, ease }}>
            {state === 'idle' && <div className="gen-summary">
              <strong className="display gen-summary-term">{term || 'Choose a term'}</strong>
              <ul>{ordered.length ? ordered.map(item => <motion.li layout key={item.id} data-department={item.id} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }}><span className="dot" />{item.name}</motion.li>)
                : <li className="muted">No departments selected</li>}</ul>
              {error && <p className="notice" role="alert">{error}</p>}
              <Button className="gen-run" onClick={run} disabled={!term || !selected.length}><Play /> {error ? 'Retry solver' : 'Run solver'}</Button>
              <p className="gen-note">Running again replaces the saved draft for this term and these departments.</p>
            </div>}
            {state === 'running' && <Running selected={selected} onStop={stop} />}
            {state === 'done' && <Results result={result} stale={ranWith !== config} onReset={() => setResult(null)} />}
          </motion.div>
        </AnimatePresence>
      </motion.aside>
    </div>
  </section>;
}
