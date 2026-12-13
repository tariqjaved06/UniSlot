import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeftRight, ArrowUpRight, Building2, CalendarRange, ClipboardList, Plus, Search, X } from 'lucide-react';
import { Button, Field } from '../components/ui/Controls';
import { ease } from '../components/motion';
import { Metrics, SampleTag, Segmented } from '../components/ui/Data';
import WorkspaceHeader from '../components/sections/WorkspaceHeader';
import { useApiData } from '../hooks/useApiData';
import {
  addTerm, applyRollover, days as teachingDays, departments, getHealth, historicalTerm, getPrograms, getRollover, getRooms, getTermRows, getTimetable,
} from '../lib/api';
import { clock, electiveName, sessionKey, subjectLabName } from '../lib/schedule';

const tabs = [
  { id: 'week', label: 'My week', icon: CalendarRange, summary: 'One section, instructor or room across the teaching week.' },
  { id: 'rollover', label: 'Cohort rollover', icon: ArrowLeftRight, summary: 'Advance continuing cohorts and record graduating sections.' },
  { id: 'rooms', label: 'Rooms', icon: Building2, summary: 'Teaching spaces, capacities and lab stations.' },
  { id: 'planning', label: 'Program readiness', icon: ClipboardList, summary: 'Cohort counts and course allocations by program.' },
];
const viewAliases = { section: ['week', 'Section'], faculty: ['week', 'Teacher'], teacher: ['week', 'Teacher'], room: ['week', 'Room'] };
const outcomeLabels = { promoted: 'Promoted', graduated: 'Graduated', promote: 'Ready to promote', graduate: 'Ready to graduate', review: 'Review needed' };
const departmentNames = Object.fromEntries(departments.map(item => [item.id, item.name]));
const displaySection = section => section.replace('-', ' ');
const stageMotion = {
  initial: { opacity: 0, y: 16, filter: 'blur(6px)' },
  animate: { opacity: 1, y: 0, filter: 'blur(0px)' },
  exit: { opacity: 0, y: -10, filter: 'blur(6px)' },
  transition: { duration: 0.45, ease },
};

/* ---- My week ----------------------------------------------------------- */
const loadTimetable = (signal, term) => term ? getTimetable(term, signal) : Promise.resolve(null);

function SessionCard({ session, mode, section, showTime }) {
  const department = session.department || (session.sections.some(section => section.startsWith('ELC')) ? 'PHY' : 'CS');
  return <div className="week-session" data-department={department} data-lab={session.component === 'Lab' || undefined}>
    {showTime && <span className="week-session-time mono">{clock(session.start_time)}–{clock(session.end_time)}</span>}
    <span className="week-session-meta mono"><b>{electiveName(session, section) || session.course_code}</b> {session.component}{session.lab_groups > 1 ? ` ${session.lab_group}/${session.lab_groups}` : ''}{session.elective_status === 'reserved' && ' · Reserved'}</span>
    <strong>{subjectLabName(session) || session.title}</strong>
    <small title={session.instructor_basis ?? undefined}>{session.room_id} · {mode === 'Section' ? session.teacher || 'Instructor needed' : session.sections.map(displaySection).join(', ')}</small>
  </div>;
}

function MyWeek({ terms, initialMode }) {
  const [chosenTerm, setChosenTerm] = useState('');
  const [mode, setMode] = useState(initialMode);
  const [selection, setSelection] = useState('');
  const [layout, setLayout] = useState('Week');
  const term = chosenTerm || terms?.find(item => item !== historicalTerm) || terms?.[0] || '';
  const { data, error } = useApiData(loadTimetable, term);

  const sessions = data?.sessions || [];
  const days = (data?.source === 'history' ? teachingDays.slice(0, -1) : teachingDays).map(day => [day.slice(0, 3), day]);
  const sectionCodes = data?.sections?.map(section => section.section_code) ?? [...new Set(sessions.flatMap(session => session.sections))].sort();
  const property = mode === 'Teacher' ? 'teacher' : 'room_id';
  const options = mode === 'Section'
    ? sectionCodes.map(value => ({ value, label: displaySection(value) }))
    : [...new Set(sessions.map(session => session[property]).filter(Boolean))].sort().map(value => ({ value, label: value }));
  const active = options.some(({ value }) => value === selection) ? selection : options[0]?.value || '';
  const filtered = sessions.filter(session => mode === 'Section' ? session.sections.includes(active) : session[property] === active);
  const week = days.map(([day, title]) => ({ day, title, sessions: filtered.filter(session => session.day === day).sort((a, b) => a.start_slot - b.start_slot) }));
  const section = data?.sections?.find(entry => entry.section_code === active);
  const grid = data?.grid || [];
  const generation = data?.generation;
  const stats = generation?.search_stats || data?.search_stats;

  return <>
    <div className="panel filter-bar week-filters">
      <Field label="Teaching term"><select value={term} disabled={!terms?.length} onChange={event => { setChosenTerm(event.target.value); setSelection(''); }}>
        {(terms?.length ? terms : [term]).filter(Boolean).map(item => <option key={item}>{item}</option>)}
      </select></Field>
      <Field label="View by"><select value={mode} onChange={event => { setSelection(''); setMode(event.target.value); }}>
        <option>Section</option><option value="Teacher">Instructor</option><option>Room</option>
      </select></Field>
      <Field label={mode === 'Teacher' ? 'Instructor' : mode}><select value={active} disabled={!options.length} onChange={event => setSelection(event.target.value)}>
        {options.length ? options.map(({ value, label }) => <option key={value} value={value}>{label}</option>) : <option value="">No entries</option>}
      </select></Field>
    </div>

    {error && <p className="notice" role="alert">{error}</p>}
    {!data && !error && <div className="loading-row" role="status"><span className="loader-dot" /> Loading the teaching week…</div>}

    {data && <>
      <Metrics items={[
        { label: 'This week', value: filtered.length, detail: (mode === 'Section' ? displaySection(active) : active) || 'No selection' },
        { label: 'Scheduled sessions', value: sessions.length, detail: data.source === 'history' ? 'Imported source records' : data.source === 'sample' ? 'Sample timetable' : 'Saved draft' },
        { label: 'Search time', value: stats ? stats.seconds.toFixed(2) + ' s' : '—', detail: stats ? `${stats.backtracks ?? 0} backtracks` : 'Measured at generation' },
        { label: 'Students', value: section?.confirmed_count ?? '—', detail: section ? 'Confirmed headcount' : 'Shown for sections' },
      ]} />

      {!!section?.outside_timetable?.length && <p className="notice">Outside the weekly timetable · {section.outside_timetable.join(', ')}</p>}

      <div className="week-toolbar">
        <p className="results-label" role="status"><CalendarRange aria-hidden="true" /><span><b>{filtered.length}</b> {filtered.length === 1 ? 'session' : 'sessions'}</span><SampleTag source={data.source} /></p>
        <div className="week-toolbar-end">
          <ul className="schedule-legend"><li><span className="legend-swatch" /> Lecture</li><li><span className="legend-swatch lab" /> Lab</li></ul>
          <Segmented id="week-layout" label="Layout" value={layout} onChange={setLayout} options={[['Week', 'Week'], ['Agenda', 'Agenda']]} />
        </div>
      </div>

      {!filtered.length && <div className="empty-state"><p>{sessions.length ? 'No sessions for this selection. Try another section, instructor or room.' : 'This term has no scheduled sessions yet.'}</p><Button to="/generate" size="sm">Generate a draft</Button></div>}

      <AnimatePresence mode="wait">
        {!!filtered.length && layout === 'Week' && <motion.div key={'week' + active + term} {...stageMotion} className="week-scroll" role="region" aria-label="Weekly schedule" tabIndex={0} data-lenis-prevent>
          <div className="week-grid" style={{ '--days': days.length, '--slots': grid.length }}>
            <span className="week-head week-head-time mono">Time</span>
            {days.map(([abbr, title], index) => <span className="week-head mono" key={abbr} style={{ gridColumn: index + 2 }}>{title}</span>)}
            {grid.map((slot, row) => <span className="week-time mono" key={slot.slot_no} style={{ gridRow: row + 2 }}>{clock(slot.start_time)}<small>{clock(slot.end_time)}</small></span>)}
            {grid.flatMap((slot, row) => days.map(([day], column) => <span key={slot.slot_no + day} className="week-cell" style={{ gridRow: row + 2, gridColumn: column + 2 }}
              data-closed={(day === 'Sat' && clock(slot.start_time) >= '14:30') || undefined} />))}
            {week.flatMap(({ sessions: daySessions }, column) => daySessions.map((session, index) => {
              const row = grid.findIndex(slot => slot.slot_no === session.start_slot);
              if (row < 0) return null;
              return <motion.div key={sessionKey(session)} className="week-slot"
                style={{ gridColumn: column + 2, gridRow: `${row + 2} / span ${session.end_slot - session.start_slot + 1}` }}
                initial={{ opacity: 0, scale: 0.92, filter: 'blur(4px)' }} animate={{ opacity: 1, scale: 1, filter: 'blur(0px)' }}
                transition={{ duration: 0.5, ease, delay: 0.05 + (column * 3 + index) * 0.03 }}>
                <SessionCard session={session} mode={mode} section={mode === 'Section' ? active : undefined} />
              </motion.div>;
            }))}
          </div>
        </motion.div>}

        {!!filtered.length && layout === 'Agenda' && <motion.div key={'agenda' + active + term} {...stageMotion} className="agenda">
          {week.map(({ day, title, sessions: daySessions }) => <section className="agenda-day" key={day}>
            <h3 className="display">{title}</h3>
            {daySessions.length ? <div className="agenda-list">{daySessions.map(session => <SessionCard key={sessionKey(session)} session={session} mode={mode} section={mode === 'Section' ? active : undefined} showTime />)}</div>
              : <p className="agenda-empty">No sessions</p>}
          </section>)}
        </motion.div>}
      </AnimatePresence>
    </>}
  </>;
}

/* ---- Cohort rollover ---------------------------------------------------- */
const loadRollover = (signal, key) => key ? getRollover(signal, key) : Promise.resolve(null);

function AddTermForm({ onAdded }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const created = await addTerm(form.get('season'), Number(form.get('year')));
      onAdded(created.term);
      setOpen(false);
    } catch (problem) {
      setError(problem.status === 502 || problem.status === 503 ? 'Adding a term needs the live database.' : problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <AnimatePresence mode="wait" initial={false}>
    {!open
      ? <motion.div key="button" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}><Button variant="secondary" onClick={() => setOpen(true)}><Plus /> Add term</Button></motion.div>
      : <motion.form key="form" className="add-term" onSubmit={submit} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease }}>
        <Field label="Season"><select name="season"><option>Fall</option><option>Spring</option></select></Field>
        <Field label="Year"><input name="year" type="number" min="1" max="9999" required defaultValue={2029} /></Field>
        <Button type="submit" variant="secondary" disabled={busy}>{busy ? 'Saving…' : 'Save term'}</Button>
        <Button variant="ghost" disabled={busy} onClick={() => setOpen(false)}><X /> Cancel</Button>
        {error && <p className="add-term-error" role="alert">{error}</p>}
      </motion.form>}
  </AnimatePresence>;
}

function Rollover() {
  const [termVersion, setTermVersion] = useState(0);
  const { data: termData, error: termError } = useApiData(getTermRows, termVersion);
  const termRows = termData?.data || [];
  const [previous, setPrevious] = useState('');
  const [upcoming, setUpcoming] = useState('');
  const [version, setVersion] = useState(0);
  const [outcome, setOutcome] = useState('all');
  const [busy, setBusy] = useState(false);
  const [applyError, setApplyError] = useState('');
  const from = previous || termRows.at(-2)?.term || '';
  const to = upcoming || termRows.at(-1)?.term || '';
  const { data, error } = useApiData(loadRollover, from && to ? `${from}|${to}|${version}` : '');
  const rows = data?.data;
  const visible = (rows || []).filter(row => outcome === 'all' || row.action === outcome);
  const count = (...types) => rows ? rows.filter(row => types.includes(row.action)).length : '—';
  const pending = !!rows?.some(row => row.action === 'graduate' || row.action === 'promote');

  async function apply() {
    setBusy(true);
    setApplyError('');
    try {
      await applyRollover(from, to);
      setVersion(value => value + 1);
    } catch (problem) {
      setApplyError(problem.status === 502 || problem.status === 503 ? 'Applying a rollover needs the live database.' : problem.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <div className="panel rollover-controls">
      <Field label="Previous term"><select value={from} disabled={busy || !termRows.length} onChange={event => setPrevious(event.target.value)}>
        {termRows.map(({ term }) => <option key={term}>{term}</option>)}
      </select></Field>
      <span className="rollover-arrow" aria-hidden="true"><ArrowLeftRight /></span>
      <Field label="Next term"><select value={to} disabled={busy || !termRows.length} onChange={event => setUpcoming(event.target.value)}>
        {termRows.map(({ term }) => <option key={term}>{term}</option>)}
      </select></Field>
      <Button disabled={busy || !pending || from === to || data?.source === 'sample'} onClick={apply}>{busy ? 'Applying…' : 'Apply rollover'}</Button>
      <AddTermForm onAdded={term => { setTermVersion(value => value + 1); setUpcoming(term); }} />
    </div>

    {(termError || error || applyError) && <p className="notice" role="alert">{applyError || error || termError}</p>}

    <Metrics items={[
      { label: 'Continuing cohorts', value: count('promote', 'promoted'), detail: 'Advance one semester' },
      { label: 'Graduating cohorts', value: count('graduate', 'graduated'), detail: 'Complete semester 8' },
      { label: 'Needs review', value: count('review'), detail: 'Requires a cohort decision' },
    ]} />

    <section className="panel table-panel">
      <div className="table-panel-head">
        <div><h2 className="display">Cohorts</h2><p className="results-label">{from} → {to} <SampleTag source={data?.source} /></p></div>
        <Field label="Outcome"><select value={outcome} onChange={event => setOutcome(event.target.value)}>
          <option value="all">All outcomes</option>{Object.entries(outcomeLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></Field>
      </div>
      <div className="table-scroll" role="region" aria-label="Cohort rollover table" tabIndex={0} data-lenis-prevent>
        <table className="data-table">
          <thead><tr><th scope="col">Program</th><th scope="col">Previous section</th><th scope="col">Next section</th><th scope="col">Outcome</th></tr></thead>
          <tbody>{visible.map((row, index) => <motion.tr key={row.section_pk} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.4, ease, delay: Math.min(index * 0.025, 0.5) }}>
            <td>{row.program}</td>
            <th scope="row">{displaySection(row.section_code)}</th>
            <td>{row.next_code && row.action !== 'review' ? displaySection(row.next_code) : '—'}</td>
            <td><span className="status" data-status={row.action}>{outcomeLabels[row.action]}</span></td>
          </motion.tr>)}</tbody>
        </table>
      </div>
      {!visible.length && <p className="table-empty">{rows ? 'No cohorts for this selection.' : 'Loading cohorts…'}</p>}
    </section>
  </>;
}

/* ---- Rooms --------------------------------------------------------------- */
function Rooms() {
  const { data, error } = useApiData(getRooms);
  const [search, setSearch] = useState('');
  const [kind, setKind] = useState('all');
  const rooms = data?.data || [];
  const needle = search.trim().toLowerCase();
  const visible = rooms.filter(room => (kind === 'all' || room.room_type === kind) &&
    [room.room_id, room.building_code, room.room_type, room.lab_kind].some(value => value?.toLowerCase().includes(needle)));
  const seats = rooms.reduce((sum, room) => sum + (room.capacity || 0), 0);
  const largest = Math.max(1, ...rooms.map(room => room.capacity || 0));

  return <>
    {error && <p className="notice" role="alert">{error}</p>}
    {!data && !error && <div className="loading-row" role="status"><span className="loader-dot" /> Loading room inventory…</div>}
    {data && <>
      <Metrics items={[
        { label: 'Teaching spaces', value: rooms.length, detail: `${rooms.filter(room => room.room_type === 'lab').length} labs` },
        { label: 'Total seats', value: seats, detail: 'Recorded capacity' },
        { label: 'Awaiting checks', value: rooms.filter(room => !room.verified).length, detail: 'Capacity estimated' },
      ]} />
      <section className="panel table-panel">
        <div className="table-panel-head">
          <div><h2 className="display">Room inventory</h2><p className="results-label"><span><b>{visible.length}</b> of {rooms.length}</span><SampleTag source={data.source} /></p></div>
          <div className="table-panel-tools">
            <Segmented id="room-kind" label="Room type" value={kind} onChange={setKind} options={[['all', 'All'], ['lecture', 'Lecture'], ['lab', 'Lab']]} />
            <label className="search-field compact-search"><Search aria-hidden="true" /><input className="input" type="search" aria-label="Search rooms" placeholder="Room, building, type" value={search} onChange={event => setSearch(event.target.value)} /></label>
          </div>
        </div>
        <div className="table-scroll" role="region" aria-label="Room inventory table" tabIndex={0} data-lenis-prevent>
          <table className="data-table">
            <thead><tr><th scope="col">Room</th><th scope="col">Building</th><th scope="col">Type</th><th scope="col">Capacity</th><th scope="col">Working stations</th></tr></thead>
            <tbody>{visible.map(room => <tr key={room.room_id}>
              <th scope="row" className="mono">{room.room_id}</th>
              <td>{room.building_code}</td>
              <td>{room.room_type}{room.lab_kind ? ' · ' + room.lab_kind : ''}</td>
              <td>{room.capacity == null ? <span className="muted">Unknown</span> : <span className="capacity">
                <span className="capacity-bar"><motion.span initial={{ scaleX: 0 }} animate={{ scaleX: room.capacity / largest }} transition={{ duration: 0.9, ease }} /></span>
                {room.capacity}{!room.verified && <span className="status" data-status="review">estimated</span>}
              </span>}</td>
              <td className="mono">{room.working_stations ?? '—'}</td>
            </tr>)}</tbody>
          </table>
        </div>
        {!visible.length && <p className="table-empty">No rooms match your search.</p>}
      </section>
    </>}
  </>;
}

/* ---- Program readiness --------------------------------------------------- */
function Planning({ terms }) {
  const [chosen, setChosen] = useState('');
  const term = chosen || terms?.[0] || '';
  const { data, error } = useApiData(getPrograms, term);
  const programs = data?.data;
  const total = column => programs ? programs.reduce((sum, row) => sum + row[column], 0) : '—';

  return <>
    <Metrics items={[
      { label: 'Cohorts', value: total('cohorts'), detail: 'Registered for this term' },
      { label: 'Confirmed headcounts', value: total('confirmed_counts'), detail: 'Cohorts with verified counts' },
      { label: 'Course allocations', value: total('cohorts_with_allocations'), detail: 'Cohorts with a term plan' },
    ]} />
    <section className="panel table-panel">
      <div className="table-panel-head">
        <div><h2 className="display">Program readiness</h2><p className="results-label">Counts are cohorts. Draft references come from earlier teaching records. <SampleTag source={data?.source} /></p></div>
        <Field label="Teaching term"><select value={term} disabled={!terms?.length} onChange={event => setChosen(event.target.value)}>
          {(terms?.length ? terms : [term]).filter(Boolean).map(item => <option key={item}>{item}</option>)}
        </select></Field>
      </div>
      {error && <p className="notice" role="alert">{error}</p>}
      {!programs && !error && <p className="table-empty">Loading program readiness…</p>}
      {programs && <div className="table-scroll" role="region" aria-label="Program readiness table" tabIndex={0} data-lenis-prevent>
        <table className="data-table">
          <thead><tr><th scope="col">Program</th><th scope="col">Department</th><th scope="col">Cohorts</th><th scope="col">Confirmed</th><th scope="col">Allocated</th><th scope="col">Draft refs</th><th scope="col">Missing refs</th></tr></thead>
          <tbody>{programs.map(program => {
            const ready = program.cohorts ? program.cohorts_with_allocations / program.cohorts : 0;
            return <tr key={program.program} data-department={program.dept_code}>
              <th scope="row"><span className="dot" /> {program.program}</th>
              <td>{departmentNames[program.dept_code] || program.dept_code}</td>
              <td className="mono">{program.cohorts}</td>
              <td className="mono">{program.confirmed_counts}</td>
              <td><span className="capacity"><span className="capacity-bar dept"><motion.span initial={{ scaleX: 0 }} animate={{ scaleX: ready }} transition={{ duration: 1, ease }} /></span><span className="mono">{program.cohorts_with_allocations}</span></span></td>
              <td className="mono">{program.cohorts_with_draft_references}</td>
              <td className="mono" data-alert={program.cohorts_without_course_reference > 0 || undefined}>{program.cohorts_without_course_reference}</td>
            </tr>;
          })}</tbody>
        </table>
      </div>}
    </section>
  </>;
}

/* ---- Page ---------------------------------------------------------------- */
function ConnectionStatus() {
  const { data, error } = useApiData(getHealth);
  const state = data ? 'ready' : error ? 'offline' : 'checking';
  return <span className="connection" data-state={state} role="status">
    <span className="connection-dot" aria-hidden="true" />
    {state === 'ready' ? 'Database connected' : state === 'offline' ? 'Offline · showing sample data' : 'Connecting…'}
  </span>;
}

export default function Workspace({ terms }) {
  const [params, setParams] = useSearchParams();
  const requested = params.get('view') || '';
  const [tabFromAlias, modeFromAlias] = viewAliases[requested] || [];
  const active = tabs.some(tab => tab.id === requested) ? requested : tabFromAlias || 'week';
  const current = tabs.find(tab => tab.id === active);

  return <section className="shell workspace">
    <WorkspaceHeader eyebrow="Workspace" title={'Planning *workspace.*'} action={<ConnectionStatus />}>
      Personal weekly views for students and faculty, plus the planner's tools: cohort rollover, room inventory and program readiness.
    </WorkspaceHeader>

    <motion.nav className="workspace-tabs" aria-label="Workspace tools" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease, delay: 0.45 }}>
      {tabs.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={active === id} onClick={() => setParams({ view: id }, { replace: true })}>
        {active === id && <motion.span className="workspace-tab-pill" layoutId="workspace-tab" transition={{ type: 'spring', stiffness: 380, damping: 34 }} />}
        <Icon aria-hidden="true" /><span>{label}</span>
      </button>)}
      <Link className="workspace-tabs-link" to="/faculty">Faculty directory <ArrowUpRight aria-hidden="true" /></Link>
    </motion.nav>

    <AnimatePresence mode="wait">
      <motion.div key={active} className="workspace-stage" {...stageMotion}>
        <p className="workspace-stage-summary">{current.summary}</p>
        {active === 'week' && <MyWeek terms={terms} initialMode={modeFromAlias || 'Section'} />}
        {active === 'rollover' && <Rollover />}
        {active === 'rooms' && <Rooms />}
        {active === 'planning' && <Planning terms={terms?.filter(term => term !== historicalTerm)} />}
      </motion.div>
    </AnimatePresence>
  </section>;
}
