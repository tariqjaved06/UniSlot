import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import { BookOpen, Search, Users, X } from 'lucide-react';
import { departments, getFaculty } from '../lib/api';
import { useApiData } from '../hooks/useApiData';
import { trackPointer } from '../hooks/usePointerSpotlight';
import { Button, Field } from '../components/ui/Controls';
import { ease } from '../components/motion';
import WorkspaceHeader from '../components/sections/WorkspaceHeader';

const assignmentStatuses = { confirmed: 'Confirmed', planned_candidate: 'Proposed', draft: 'Scheduled in draft' };
const evidenceLinks = sources => [...new Set(sources || [])].filter(url => /^https?:\/\//i.test(url));

function Sources({ urls }) {
  return evidenceLinks(urls).map((url, index) =>
    <a className="source-link" href={url} key={url} target="_blank" rel="noreferrer">Source {index + 1}</a>);
}

function educationKey(text) {
  return text.toLowerCase().replace(/\b(?:in|from)\b/g, '').replace(/[^a-z0-9]/g, '');
}

function Qualifications({ education, qualifications }) {
  const remaining = qualifications.filter(item => {
    const description = educationKey(item.description);
    return !education.some(record => {
      const degree = educationKey(record.degree);
      const institution = record.institution ? educationKey(record.institution) : '';
      return description === degree || (institution && description === degree + institution) ||
        (institution && description === degree + institution + record.completion_year);
    });
  });

  return <section className="faculty-qualifications">
    <h3>Qualifications</h3>
    {education.length || remaining.length ? <ul>
      {education.map(({ degree, institution, completion_year, specialization }, index) => {
        const detail = [institution, completion_year].filter(Boolean).join(' · ');
        return <li key={degree + index}>
          <strong>{degree}</strong>
          {detail && <small>{detail}</small>}
          {specialization && <small>Specialization in {specialization}</small>}
        </li>;
      })}
      {remaining.map(item => <li key={item.description}>{item.description}</li>)}
    </ul> : <p>Qualification unavailable</p>}
  </section>;
}

function FacultyEvidence({ person }) {
  const groups = [
    ['Previously taught', person.teaching_history],
    ['Future assignments', person.future_assignments],
    ['Teaching capability', person.teaching_capabilities],
  ];
  const [profileUrl] = evidenceLinks([person.designation_source].filter(Boolean));
  const education = person.education || [];
  const qualifications = person.qualifications || (person.qualification ? [{ description: person.qualification }] : []);
  if (!profileUrl && !education.length && !qualifications.length && !groups.some(([, items]) => items?.length)) return null;
  return <details className="faculty-evidence" data-lenis-prevent>
    <summary>Qualifications and teaching record</summary>
    {profileUrl && <p><a className="source-link" href={profileUrl} target="_blank" rel="noreferrer">Public professional profile</a></p>}
    <Qualifications education={education} qualifications={qualifications} />
    {groups.map(([label, items]) => !!items?.length && <section key={label}>
      <h3>{label}</h3>
      <ul>{items.map((item, index) => <li key={index}>
        <span><code>{item.course_code}</code> {item.title}</span>
        <small>{[item.term, item.component || 'Component to review',
          assignmentStatuses[item.status] || (item.status === 'verified' ? 'Verified' : item.status === 'suggested' ? 'Suggested' : null),
          item.elective_label,
          item.status === 'suggested' || item.elective_label ? item.basis : null].filter(Boolean).join(' · ')}</small>
        {item.sections?.length > 0 && <small>{item.sections.join(', ')}</small>}
        <Sources urls={item.sources} />
      </li>)}</ul>
    </section>)}
  </details>;
}

function facultyCourses(person) {
  return [...new Set([
    ...person.subjects,
    ...[...(person.teaching_history || []), ...(person.future_assignments || []), ...(person.teaching_capabilities || [])]
      .map(item => item.course_code + ' ' + item.title),
  ])];
}

function FacultyCard({ person, index }) {
  const department = departments.find(item => item.id === person.department);
  const initials = person.full_name.trim().split(/\s+/).slice(0, 2).map(name => name[0]).join('');

  return <motion.article layout className="faculty-card spotlight" data-department={department?.id} onPointerMove={trackPointer}
    initial={{ opacity: 0, y: 20, filter: 'blur(6px)' }} animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
    exit={{ opacity: 0, scale: 0.97, filter: 'blur(4px)', transition: { duration: 0.25 } }}
    transition={{ duration: 0.6, ease, delay: Math.min(index * 0.035, 0.5) }}>
    <div className="faculty-top">
      <span className="avatar" aria-hidden="true">{initials}</span>
      <span className="tag" data-department={department?.id}>{department?.id || person.department || 'Unassigned'}</span>
    </div>
    <h2 className="display">{person.full_name}</h2>
    <p className="faculty-degree">{person.education?.[0]?.degree || person.qualification || person.designation || 'Qualification unavailable'}</p>
    <div className="faculty-subjects">
      <span className="faculty-subject-title"><BookOpen aria-hidden="true" /> Subjects</span>
      {person.subjects.length > 0 ? <ul>{person.subjects.slice(0, 3).map(item => {
        const [code, ...words] = item.split(' ');
        return <li key={item}><code>{code}</code><span>{words.join(' ')}</span></li>;
      })}</ul> : <p>Subjects unavailable</p>}
    </div>
    <FacultyEvidence person={person} />
  </motion.article>;
}

export default function Faculty() {
  const [query, setQuery] = useState('');
  const [params, setParams] = useSearchParams();
  const requestedDepartment = params.get('department');
  const department = departments.some(item => item.id === requestedDepartment) ? requestedDepartment : '';
  const [subjectChoice, setSubjectChoice] = useState(null);
  const subject = subjectChoice?.department === department ? subjectChoice.value : '';
  const setSubject = value => setSubjectChoice(value ? { department, value } : null);
  const [retry, setRetry] = useState(0);
  const { data, error } = useApiData(getFaculty, retry);
  const people = data?.data || [];
  const inDepartment = people.filter(person => !department || person.department === department)
    .map(person => ({ ...person, searchableCourses: facultyCourses(person) }));
  const subjects = [...new Set(inDepartment.flatMap(person => person.searchableCourses))].sort();
  const search = query.trim().toLowerCase();
  const visible = inDepartment.filter(person =>
    (!subject || person.searchableCourses.includes(subject)) &&
    [person.full_name, person.qualification, ...(person.education || []).flatMap(item => [item.degree, item.institution, item.specialization]), ...person.searchableCourses].join(' ').toLowerCase().includes(search));

  function setDepartment(value) {
    setParams(value ? { department: value } : {}, { replace: true });
    setSubject('');
  }

  function clearFilters() {
    setQuery('');
    setDepartment('');
  }

  return <section className="shell workspace">
    <WorkspaceHeader eyebrow="Faculty" title={'Who teaches *what.*'}>Find instructors by name, qualification or course, and open their record to see what they have taught and what they are planned to teach.</WorkspaceHeader>

    <motion.div className="panel filter-bar" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, ease, delay: 0.5 }}>
      <Field label="Search"><span className="search-field"><Search aria-hidden="true" /><input type="search" placeholder="Name, qualification or course" value={query} onChange={event => setQuery(event.target.value)} /></span></Field>
      <Field label="Department"><select value={department} onChange={event => setDepartment(event.target.value)}><option value="">All departments</option>{departments.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></Field>
      <Field label="Subject"><select value={subject} onChange={event => setSubject(event.target.value)}><option value="">All subjects</option>{subjects.map(item => <option key={item}>{item}</option>)}</select></Field>
    </motion.div>

    {error && <p role="alert" className="notice">{error} <button onClick={() => setRetry(value => value + 1)}>Retry</button></p>}
    {!data && !error && <div className="loading-row" role="status"><span className="loader-dot" /> Loading the faculty directory…</div>}
    {data && <div className="directory-meta">
      <p className="results-label" role="status"><Users aria-hidden="true" /><span><b>{visible.length}</b> {visible.length === 1 ? 'instructor' : 'instructors'}</span>{data.source === 'sample' && <><span className="meta-sep" /><span className="tag">Sample directory</span></>}</p>
      {(query || department || subject) && <Button variant="ghost" onClick={clearFilters}><X aria-hidden="true" /> Clear filters</Button>}
    </div>}
    {data && <motion.div layout className="faculty-grid">
      <AnimatePresence mode="popLayout">
        {visible.map((person, index) => <FacultyCard key={person.teacher_id} person={person} index={index} />)}
      </AnimatePresence>
    </motion.div>}
    {data && !visible.length && <p className="notice">No instructors match these filters.</p>}
  </section>;
}
