import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { AlertTriangle, ArrowUpRight, CalendarDays, ChevronDown, Download, Search, X } from 'lucide-react';
import { Button, Field } from '../components/ui/Controls';
import { Metrics, Segmented } from '../components/ui/Data';
import { ease } from '../components/motion';
import WorkspaceHeader from '../components/sections/WorkspaceHeader';
import { days as teachingDays, departments, getTimetable, historicalTerm } from '../lib/api';
import { clock, electiveName, exportSchedule, findClashes, sessionKey, subjectLabName } from '../lib/schedule';
import { useApiData } from '../hooks/useApiData';
import { setScrollLock } from '../hooks/useLenis';

const loadTimetable = (signal, term) => term ? getTimetable(term, signal) : Promise.resolve(null);
const focusModes = [['section', 'Section'], ['teacher', 'Instructor'], ['room', 'Room'], ['all', 'Everything']];
const focusValues = { section: session => session.sections, teacher: session => [session.teacher], room: session => [session.room_id] };
const focusLabels = { section: 'Section', teacher: 'Instructor', room: 'Room' };
const electiveOptions = [
  ['all', 'All classes'], ['electives', 'All elective slots'], ['offered', 'Offered electives'], ['reserved', 'Reserved slots'],
];
const sourceLabels = { sample: 'Sample timetable', draft: 'Saved draft', history: 'Fall 2026 source records' };
const departmentOf = session => session.department || (session.sections.some(section => section.startsWith('ELC')) ? 'PHY' : 'CS');
const displaySection = section => section.replace('-', ' ');
const periods = session => session.end_slot - session.start_slot + 1;
// On phones a single day reads better than a six-column week: start on today,
// or Monday at the weekend (the historical term has no Saturday column).
const phoneDay = () => {
  if (typeof window === 'undefined' || !window.matchMedia('(max-width: 640px)').matches) return 'all';
  const today = new Date().toLocaleDateString('en-US', { weekday: 'short' });
  return ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].includes(today) ? today : 'Mon';
};
const isClosed = (day, slot) => day === 'Sat' && clock(slot.start_time) >= '14:30';

/* Each day is split into lanes so overlapping sessions sit side by side instead of on top of each other. */
function laneLayout(daySessions) {
  const ends = [];
  const placed = [...daySessions].sort((a, b) => a.start_slot - b.start_slot || b.end_slot - a.end_slot).map(session => {
    let lane = ends.findIndex(end => end < session.start_slot);
    if (lane < 0) { lane = ends.length; ends.push(session.end_slot); } else ends[lane] = session.end_slot;
    return { session, lane };
  });
  return { placed, lanes: Math.max(1, ends.length) };
}

function SessionCard({ session, focus, section, clash, onSelect, style, delay }) {
  const elective = electiveName(session, section);
  const who = focus === 'teacher' ? session.sections.map(displaySection).join(', ') : session.teacher || (session.historical ? 'Instructor not listed' : 'Instructor pending');
  return <motion.button type="button" className="tt-session" data-department={departmentOf(session)} data-lab={session.component === 'Lab' || undefined}
    data-clash={clash || undefined} style={style} onClick={() => onSelect(session)}
    initial={{ opacity: 0, scale: 0.94, filter: 'blur(4px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }} transition={{ duration: 0.5, ease, delay }}>
    <span className="tt-session-top mono"><b>{elective || session.course_code}</b>{session.component}{session.lab_groups > 1 ? ` · G${session.lab_group}` : ''}{session.elective_status === 'reserved' && ' · Reserved'}</span>
    <strong>{subjectLabName(session) || session.title}</strong>
    <small>{focus === 'room' ? who : `${session.room_id} · ${who}`}</small>
    {periods(session) > 1 && <span className="tt-session-time mono">{clock(session.start_time)}–{clock(session.end_time)}</span>}
    {clash && <span className="tt-clash"><AlertTriangle aria-hidden="true" /> Clash</span>}
  </motion.button>;
}

/** Calendar for one section, instructor or room: sessions stretch across every period they use. */
function Calendar({ grid, days, sessions, conflicts, focus, section, onSelect, animationKey }) {
  const columns = days.map(([abbr, title]) => ({ abbr, title, ...laneLayout(sessions.filter(session => session.day === abbr)) }));
  const rowOf = slotNo => grid.findIndex(slot => slot.slot_no === slotNo);
  const template = `64px ${columns.map(column => `minmax(${column.lanes * 150}px, ${column.lanes}fr)`).join(' ')}`;

  return <div className="tt-scroll" role="region" aria-label="Weekly calendar" tabIndex={0} data-lenis-prevent>
    <div className="tt-calendar" style={{ gridTemplateColumns: template, '--slots': grid.length }}>
      <span className="tt-corner mono">Time</span>
      {columns.map(({ abbr, title, placed }) => <span className="tt-day-head" key={abbr}>{title}<small className="mono">{placed.length || '—'}</small></span>)}
      <div className="tt-times">{grid.map(slot => <span className="tt-time mono" key={slot.slot_no}>{clock(slot.start_time)}<small>{clock(slot.end_time)}</small></span>)}</div>
      {columns.map(({ abbr, placed, lanes }, column) => <div className="tt-day" key={abbr} style={{ gridTemplateColumns: `repeat(${lanes}, minmax(0, 1fr))` }}>
        {grid.map((slot, row) => isClosed(abbr, slot) && <span key={slot.slot_no} className="tt-closed" style={{ gridRow: row + 1 }}>Closed</span>)}
        {placed.map(({ session, lane }, index) => {
          const row = rowOf(session.start_slot);
          if (row < 0) return null;
          return <SessionCard key={animationKey + sessionKey(session)} session={session} focus={focus} section={section} clash={conflicts.has(sessionKey(session))} onSelect={onSelect}
            style={{ gridRow: `${row + 1} / span ${periods(session)}`, gridColumn: lane + 1 }} delay={Math.min(0.05 + (column * 4 + index) * 0.025, 0.7)} />;
        })}
      </div>)}
    </div>
  </div>;
}

/** Whole-term overview: every period as a cell, shaded by how busy it is, with one chip per session. */
function Overview({ grid, days, sessions, conflicts, onSelect, animationKey }) {
  const cells = new Map();
  for (const session of sessions) {
    const key = session.day + session.start_slot;
    cells.set(key, [...(cells.get(key) || []), session]);
  }
  const busiest = Math.max(1, ...[...cells.values()].map(list => list.length));
  let order = 0;

  return <div className="tt-scroll" role="region" aria-label="Week overview" tabIndex={0} data-lenis-prevent>
    <div className="tt-overview" style={{ gridTemplateColumns: `64px repeat(${days.length}, minmax(170px, 1fr))` }}>
      <span className="tt-corner mono">Time</span>
      {days.map(([abbr, title]) => <span className="tt-day-head" key={abbr}>{title}<small className="mono">{sessions.filter(session => session.day === abbr).length || '—'}</small></span>)}
      {grid.map(slot => [
        <span className="tt-time mono" key={slot.slot_no}>{clock(slot.start_time)}<small>{clock(slot.end_time)}</small></span>,
        ...days.map(([abbr]) => {
          const list = (cells.get(abbr + slot.slot_no) || []).sort((a, b) => a.course_code.localeCompare(b.course_code));
          if (isClosed(abbr, slot)) return <span className="tt-cell tt-closed" key={abbr + slot.slot_no}>Closed</span>;
          return <div className="tt-cell" key={abbr + slot.slot_no} style={{ '--load': list.length / busiest }}>
            {list.map(session => {
              order += 1;
              return <motion.button type="button" key={animationKey + sessionKey(session)} className="tt-chip" data-department={departmentOf(session)}
                data-clash={conflicts.has(sessionKey(session)) || undefined} onClick={() => onSelect(session)}
                title={`${subjectLabName(session) || session.title} · ${session.component} · ${session.room_id}`}
                initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.4, ease, delay: Math.min(order * 0.01, 0.6) }}>
                <b className="mono">{electiveName(session) || session.course_code}</b><span>{session.room_id}{session.elective_status === 'reserved' && ' · Reserved'}</span>{periods(session) > 1 && <i className="mono">{periods(session)}p</i>}
              </motion.button>;
            })}
          </div>;
        }),
      ])}
    </div>
  </div>;
}

function SessionDrawer({ session, schedule, clashes, section, onClose, onFocus }) {
  const close = useRef(null);
  const closeHandler = useRef(onClose);
  closeHandler.current = onClose;
  const open = !!session;
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    setScrollLock(true);
    close.current?.focus({ preventScroll: true });
    const onKey = event => { if (event.key === 'Escape') closeHandler.current(); };
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('keydown', onKey); setScrollLock(false); previous?.focus?.({ preventScroll: true }); };
  }, [open]);

  const roomReview = session && schedule?.room_reviews?.[session.room_id];
  const labName = session && subjectLabName(session);
  const own = session ? clashes.filter(clash => clash.ids.includes(sessionKey(session))) : [];
  const day = session && teachingDays.find(item => item.startsWith(session.day));

  // Portalled to <body>: the page-transition wrapper's transform would otherwise anchor this fixed panel to the page.
  return createPortal(<AnimatePresence>
    {session && <motion.div key="backdrop" className="drawer-backdrop" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }} />}
    {session && <motion.aside key="drawer" className="drawer" role="dialog" aria-modal="true" aria-labelledby="drawer-title" data-department={departmentOf(session)} data-lenis-prevent
      initial={{ x: '105%' }} animate={{ x: 0 }} exit={{ x: '105%' }} transition={{ type: 'spring', stiffness: 260, damping: 32 }}>
      <div className="drawer-head">
        <span className="tag" data-department={departmentOf(session)}>{electiveName(session, section) || session.course_code} · {session.component}</span>
        <button ref={close} type="button" className="icon-button" aria-label="Close session details" onClick={onClose}><X /></button>
      </div>
      <h2 id="drawer-title" className="display">{labName || session.title}</h2>
      {session.elective_status === 'reserved' && <section className="drawer-block"><h3>Pending coverage</h3>
        <ul>{session.elective_notes.map(note => <li key={note}>{note}</li>)}</ul>
      </section>}
      {session.elective_status === 'offered' && <section className="drawer-block"><h3>Offered subject</h3>
        <p>{session.course_code}{session.proposed_elective_intake && ` · ${session.proposed_elective_intake} intake scheme`}</p>
      </section>}
      <div className="drawer-when">
        <span className="mono">{day}</span>
        <strong className="display">{clock(session.start_time)} – {clock(session.end_time)}</strong>
        <span className="mono">{periods(session) === 1 ? 'One period' : `${periods(session)} consecutive periods`}</span>
      </div>
      <dl className="drawer-facts">
        <div><dt>Room</dt><dd><button type="button" onClick={() => onFocus('room', session.room_id)}>{session.room_id} <ArrowUpRight aria-hidden="true" /></button></dd></div>
        <div><dt>Instructor</dt><dd>{session.teacher
          ? <button type="button" onClick={() => onFocus('teacher', session.teacher)}>{session.teacher} <ArrowUpRight aria-hidden="true" /></button>
          : session.historical ? 'Not listed' : 'Instructor needed'}</dd></div>
        <div className="drawer-wide"><dt>Sections</dt><dd className="drawer-sections">{session.sections.map(section =>
          <button type="button" key={section} onClick={() => onFocus('section', section)}>{displaySection(section)} <ArrowUpRight aria-hidden="true" /></button>)}</dd></div>
        {session.lab_groups > 1 && <div><dt>Lab group</dt><dd>{session.lab_group} of {session.lab_groups}</dd></div>}
      </dl>
      {!!own.length && <section className="drawer-block"><h3>Clashes</h3><ul className="conflict-list">{own.map(clash => <li key={clash.ids.join()}><AlertTriangle aria-hidden="true" />{clash.description}</li>)}</ul></section>}
      {session.instructor_basis && <section className="drawer-block"><h3>Why this instructor</h3><p>{session.instructor_basis}</p></section>}
      {roomReview && <section className="drawer-block"><h3>Room confirmation pending</h3>
        {roomReview.planning_limit != null && <p>Draft planning limit: {roomReview.planning_limit} students.</p>}
        {labName && <p>The subject identifies this lab session. Use the room code to find the shared lab.</p>}
        {session.component === 'Lab' && <p>Campus planning estimate for most labs is space for 50–60 students. Usable workstations and equipment depend on the room.</p>}
        <p>{roomReview.capacity_evidence}</p><p>{roomReview.equipment_evidence}</p><p>{roomReview.confirmation_needed}</p>
        {roomReview.source_urls.map((url, index) => <a key={url} className="source-link" href={url} target="_blank" rel="noreferrer">Room reference {index + 1}</a>)}
      </section>}
      {session.curriculum_source && <a className="source-link" href={session.curriculum_source} target="_blank" rel="noreferrer">Published curriculum source</a>}
      <p className="drawer-hint">Select a room, instructor or section to see their week.</p>
    </motion.aside>}
  </AnimatePresence>, document.body);
}

function ReviewNotes({ schedule }) {
  const [open, setOpen] = useState(false);
  const unplaced = schedule.unscheduled || [];
  const missing = schedule.missing_sections || [];
  const curriculum = schedule.curriculum_review_sections || [];
  const outside = schedule.unplaced_source_meetings || [];
  const reserved = schedule.elective_reservations || [];
  const count = unplaced.length + missing.length + curriculum.length + outside.length + reserved.length + (schedule.instructor_vacancies ? 1 : 0);
  if (!count) return null;

  return <section className="panel review-notes">
    <button type="button" className="review-notes-toggle" aria-expanded={open} onClick={() => setOpen(value => !value)}>
      <AlertTriangle aria-hidden="true" /><span><b>Draft coverage</b> · {unplaced.length} unplaced · {missing.length} without course data · {schedule.instructor_vacancies ?? 0} without an instructor{reserved.length > 0 && ` · ${reserved.length} electives pending`}</span>
      <ChevronDown aria-hidden="true" className="review-notes-chevron" />
    </button>
    <AnimatePresence initial={false}>
      {open && <motion.div className="review-notes-body" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.4, ease }}>
        <div>
          {!!schedule.classroom_capacity?.minimum_shortfall && <p>Classroom capacity: {schedule.classroom_capacity.required_slots} periods needed and {schedule.classroom_capacity.available_slots} available.</p>}
          {!!curriculum.length && <p>Published curriculum only, term plans still to confirm: {curriculum.map(section => section.section_code).join(', ')}.</p>}
          {!!missing.length && <p>Sections without course data: {missing.map(section => section.section_code).join(', ')}.</p>}
          {!!reserved.length && <ul className="warning-list">{reserved.map(slot =>
            <li key={slot.section_code + slot.label}>{slot.section_code} · {slot.label} · {slot.reasons.join(', ')}</li>)}</ul>}
          {!!unplaced.length && <ul className="warning-list">{unplaced.map(session =>
            <li key={session.offering_id + '-' + session.session_no}><code>{session.course_code}</code> {session.component} · {session.sections.join(', ')} · {session.reason}</li>)}</ul>}
          {!!outside.length && <><p>Imported entries outside the grid:</p><ul className="warning-list">{outside.map(item =>
            <li key={item.source_file + item.source_location}>{item.section_code} · {item.course_code} · {item.day} · {item.start_time ? item.start_time.slice(0, 5) : 'Time unavailable'}</li>)}</ul></>}
        </div>
      </motion.div>}
    </AnimatePresence>
  </section>;
}

export default function Timetable({ terms, termsError, result }) {
  const [params, setParams] = useSearchParams();
  const [focus, setFocus] = useState('all');
  const [choice, setChoice] = useState({});
  const [query, setQuery] = useState('');
  const [hidden, setHidden] = useState([]);
  const [electives, setElectives] = useState('all');
  const [day, setDay] = useState(phoneDay);
  const [detail, setDetail] = useState(null);
  const term = params.get('term') || result?.term || terms?.find(item => item !== historicalTerm) || terms?.[0] || '';
  const generated = result?.term === term ? result : null;
  const { data, error } = useApiData(loadTimetable, generated ? '' : term);
  const schedule = generated || data;
  const sessions = useMemo(() => schedule?.sessions || [], [schedule]);
  const clashes = useMemo(() => findClashes(sessions), [sessions]);
  const conflicts = new Set(clashes.flatMap(clash => clash.ids));
  const byKey = new Map(sessions.map(session => [sessionKey(session), session]));

  const weekDays = (schedule?.source === 'history' ? teachingDays.slice(0, -1) : teachingDays).map(item => [item.slice(0, 3), item]);
  const shownDays = day === 'all' ? weekDays : weekDays.filter(([abbr]) => abbr === day);
  const needle = query.trim().toLowerCase();
  const scope = electives === 'all' ? sessions : sessions.filter(session =>
    session.elective_label && (electives === 'electives' || session.elective_status === electives));
  const pool = scope.filter(session => !hidden.includes(departmentOf(session)) &&
    (!needle || [session.elective_label, session.course_code, session.title, subjectLabName(session), session.room_id, session.teacher, ...session.sections].some(value => value?.toLowerCase().includes(needle))));
  const options = focus === 'all' ? [] : [...new Set(scope.flatMap(focusValues[focus]).filter(Boolean))].sort();
  const active = options.includes(choice[focus]) ? choice[focus] : options[0] || '';
  const outsideTimetable = focus === 'section' && schedule?.sections?.find(section => section.section_code === active)?.outside_timetable;
  const visible = focus === 'all' ? pool : pool.filter(session => focusValues[focus](session).includes(active));
  const visibleIds = new Set(visible.map(sessionKey));
  const visibleClashes = clashes.filter(clash => clash.ids.some(id => visibleIds.has(id)));
  const animationKey = [term, focus, active, day, electives, hidden.join()].join('|');

  function focusOn(mode, value) {
    setDetail(null);
    setFocus(mode);
    setChoice(previous => ({ ...previous, [mode]: value }));
    setDay(phoneDay());
  }

  return <section className="shell workspace">
    <WorkspaceHeader eyebrow="Timetable" title={'The teaching *week.*'} action={
      <Button variant="secondary" onClick={() => exportSchedule(visible, term)} disabled={!visible.length}><Download /> Export CSV</Button>
    }>See the whole week at a glance, or focus on one section, instructor or room. Select any class for its room evidence, instructor basis and clashes.</WorkspaceHeader>

    <motion.div className="panel tt-controls" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.45 }}>
      <div className="tt-controls-row">
        <Field label="Teaching term"><select value={term} onChange={event => { setParams({ term: event.target.value }, { replace: true }); setChoice({}); }} disabled={!terms?.length}>
          {[...new Set([term, ...(terms || [])].filter(Boolean))].map(item => <option key={item}>{item}</option>)}
        </select></Field>
        <div className="field"><span>Focus on</span><Segmented id="tt-focus" label="Focus on" value={focus} onChange={mode => { setFocus(mode); setDay(phoneDay()); }} options={focusModes} /></div>
        <AnimatePresence mode="popLayout" initial={false}>
          {focus !== 'all' && <motion.div key={focus} initial={{ opacity: 0, x: -10 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.3, ease }}>
            <Field label={focusLabels[focus]}><select value={active} disabled={!options.length} onChange={event => setChoice(previous => ({ ...previous, [focus]: event.target.value }))}>
              {options.length ? options.map(item => <option key={item} value={item}>{focus === 'section' ? displaySection(item) : item}</option>) : <option value="">No entries</option>}
            </select></Field>
          </motion.div>}
        </AnimatePresence>
      </div>
      <div className="tt-controls-row tt-controls-secondary">
        <label className="search-field tt-search"><Search aria-hidden="true" /><input className="input" type="search" aria-label="Search classes" placeholder="Search course, room, instructor or section" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <Field label="Electives"><select aria-label="Electives" value={electives} onChange={event => {
          setElectives(event.target.value);
          if (event.target.value !== 'all') setDay('all');
        }}>
          {electiveOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
        <div className="tt-departments" role="group" aria-label="Show departments">
          {departments.map(({ id, name }) => <button type="button" key={id} data-department={id} aria-pressed={!hidden.includes(id)}
            onClick={() => setHidden(previous => previous.includes(id) ? previous.filter(item => item !== id) : [...previous, id])}>
            <span className="dot" />{name.replace(' (including ELC)', '')}
          </button>)}
        </div>
      </div>
    </motion.div>

    {(error || termsError) && <p className="notice" role="alert">{error || termsError}</p>}
    {!schedule && !error && !termsError && <div className="loading-row" role="status"><span className="loader-dot" /> {terms?.length === 0 ? 'No teaching terms are available.' : 'Loading timetable…'}</div>}

    {schedule && <>
      <Metrics items={[
        { label: 'Classes shown', value: visible.length, detail: `of ${sessions.length} this term` },
        { label: 'Clashes', value: visibleClashes.length, detail: visibleClashes.length ? 'Need attention' : 'No overlaps found', alert: visibleClashes.length > 0 },
        { label: 'Periods scheduled', value: visible.reduce((sum, session) => sum + periods(session), 0), detail: 'Across the week' },
        { label: 'Rooms in use', value: new Set(visible.map(session => session.room_id).filter(Boolean)).size, detail: `${new Set(visible.map(session => session.teacher).filter(Boolean)).size} instructors` },
      ]} />

      <ReviewNotes schedule={schedule} />
      {!!outsideTimetable?.length && <p className="notice">Outside the weekly timetable · {outsideTimetable.join(', ')}</p>}

      <div className="tt-toolbar">
        <p className="results-label" role="status"><CalendarDays aria-hidden="true" />
          <span>{focus === 'all' ? (day === 'all' ? 'Whole week' : teachingDays.find(name => name.startsWith(day)) || day) : <>{focusLabels[focus]} <b>{focus === 'section' ? displaySection(active) : active || '—'}</b></>}</span>
          {sourceLabels[schedule.source] && <span className="tag">{sourceLabels[schedule.source]}</span>}
        </p>
        <Segmented id="tt-day" className="tt-day-picker" label="Day" value={day} onChange={setDay} options={[['all', 'Week'], ...weekDays.map(([abbr]) => [abbr, abbr])]} />
      </div>

      {!sessions.length && <div className="empty-state"><p>This term has no scheduled sessions yet.</p><Button to="/generate" size="sm">Generate timetable</Button></div>}
      {!!sessions.length && !visible.length && <div className="empty-state"><p>No classes match these filters.</p>
        <Button variant="secondary" size="sm" onClick={() => { setQuery(''); setHidden([]); setFocus('all'); setElectives('all'); }}>Clear filters</Button></div>}

      {!!visible.length && <AnimatePresence mode="wait">
        <motion.div key={focus === 'all' ? 'overview' : 'calendar'} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.4, ease }}>
          {focus === 'all'
            ? <Overview grid={schedule.grid} days={shownDays} sessions={visible} conflicts={conflicts} onSelect={setDetail} animationKey={animationKey} />
            : <Calendar grid={schedule.grid} days={shownDays} sessions={visible} conflicts={conflicts} focus={focus} section={focus === 'section' ? active : undefined} onSelect={setDetail} animationKey={animationKey} />}
        </motion.div>
      </AnimatePresence>}

      {!!visibleClashes.length && <section className="panel tt-clashes" aria-labelledby="clash-title">
        <h2 id="clash-title" className="display">Clashes to resolve</h2>
        <ul>{visibleClashes.map((clash, index) => <motion.li key={clash.ids.join()} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease, delay: index * 0.05 }}>
          <button type="button" onClick={() => setDetail(byKey.get(clash.ids[0]))}><AlertTriangle aria-hidden="true" /><span>{clash.description}</span><ArrowUpRight aria-hidden="true" /></button>
        </motion.li>)}</ul>
      </section>}
    </>}

    <SessionDrawer session={detail} schedule={schedule} clashes={clashes} section={focus === 'section' ? active : undefined} onClose={() => setDetail(null)} onFocus={focusOn} />
  </section>;
}
