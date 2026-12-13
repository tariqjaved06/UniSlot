import { findClashes } from './schedule';

export const departments = [
  { id: 'PHY', name: 'Physics (including ELC)' },
  { id: 'CS', name: 'Computer Science' },
  { id: 'EE', name: 'Electrical Engineering' },
];

export const days = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const historicalTerm = 'Fall 2026';
const sampleTerms = ['Spring 2027', 'Fall 2027', 'Spring 2028', 'Fall 2028'];
const sampleFaculty = [
  ['Sample Instructor P1', 'PHY', 'PhD in Physics', ['PHY201 Electronics', 'PHY205 Applied Physics']],
  ['Sample Instructor P2', 'PHY', 'MS in Electronics', ['ELC210 Digital Logic Lab']],
  ['Sample Instructor C1', 'CS', 'PhD in Computer Science', ['CSC101 Programming Fundamentals']],
  ['Sample Instructor C2', 'CS', 'MS in Computer Science', ['CSC221 Data Structures']],
  ['Sample Instructor E1', 'EE', 'PhD in Electrical Engineering', ['EEE211 Circuit Analysis']],
  ['Sample Instructor E2', 'EE', 'MS in Electrical Engineering', ['EEE231 Signals and Systems']],
].map(([full_name, department, qualification, subjects], index) => ({ teacher_id: index + 1, full_name, department, qualification, subjects }));

const sampleGrid = ['08:30', '09:30', '10:30', '11:30', '12:30', '13:30', '14:30', '15:30']
  .map((start_time, index, times) => ({ slot_no: index + 1, start_time, end_time: times[index + 1] || '16:30' }));

const placements = [
  [0, 0, 1, 1, 'AB1-G05'], [2, 0, 2, 1, 'AB2-104'], [4, 0, 3, 1, 'AB1-203'],
  [1, 1, 3, 2, 'ELC-LAB'], [3, 1, 1, 1, 'AB2-104'], [5, 1, 2, 1, 'AB1-203'],
  [0, 2, 2, 1, 'AB1-G05'], [2, 2, 4, 2, 'CS-LAB'], [5, 2, 5, 2, 'EE-LAB'],
  [3, 3, 3, 1, 'AB2-104'], [4, 3, 1, 1, 'AB1-203'], [1, 4, 2, 2, 'ELC-LAB'],
  [5, 4, 4, 2, 'EE-LAB'], [0, 4, 1, 1, 'AB1-G05'], [2, 4, 3, 1, 'AB2-104'],
];
const sampleSessions = placements.map(([teacherIndex, day, start_slot, length, room_id], index) => {
  const teacher = sampleFaculty[teacherIndex];
  const [course_code, ...title] = teacher.subjects[0].split(' ');
  const end_slot = start_slot + length - 1;
  return {
    offering_id: index + 1, session_no: 1, course_code, title: title.join(' '), room_id,
    department: teacher.department, sections: [teacher.department === 'PHY' ? 'ELC-2A' : teacher.department + '-2A'],
    teacher: teacher.full_name, teacher_id: teacher.teacher_id, day: days[day].slice(0, 3),
    start_slot, end_slot, start_time: sampleGrid[start_slot - 1].start_time,
    end_time: sampleGrid[end_slot - 1].end_time, component: length === 2 ? 'Lab' : 'Lecture',
  };
});

function countSampleRepairs() {
  const [first, second, ...remaining] = sampleSessions;
  // This baseline assigns two Monday courses to the same room and time.
  const proposed = { ...second, room_id: first.room_id, start_slot: first.start_slot, end_slot: first.end_slot, start_time: first.start_time, end_time: first.end_time };
  return findClashes([first, proposed, ...remaining]).length - findClashes(sampleSessions).length;
}

export const sampleStats = [
  { label: 'Departments', value: departments.length },
  { label: 'Teachers', value: sampleFaculty.length },
  { label: 'Rooms', value: new Set(sampleSessions.map(session => session.room_id)).size },
  { label: 'Clashes resolved', value: countSampleRepairs() },
];

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

export async function api(path, body, signal) {
  const options = body === undefined ? { signal } : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal,
  };
  const response = await fetch((import.meta.env.VITE_API_BASE || '/api').replace(/\/$/, '') + path, options);
  const isJson = response.headers.get('content-type')?.includes('application/json');
  if (response.ok && isJson) return response.json();
  const problem = await response.json().catch(() => ({}));
  throw new ApiError(typeof problem.detail === 'string' ? problem.detail : 'The timetable service is unavailable. Try again shortly.', response.ok ? 404 : !isJson && response.status >= 500 ? 502 : response.status);
}

async function withSample(request, sample) {
  try {
    return { data: await request(), source: 'live' };
  } catch (error) {
    if (!(error instanceof TypeError) && ![404, 502, 503, 504].includes(error.status)) throw error;
    return { data: sample, source: 'sample' };
  }
}

export const getTerms = (signal) => withSample(
  async () => (await api('/terms', undefined, signal)).filter(row => row.preview_enabled || row.historical).map(row => row.term),
  sampleTerms,
);

export const getFaculty = (signal) => withSample(
  async () => (await api('/faculty', undefined, signal)).filter(person => !person.is_placeholder),
  sampleFaculty,
);

const termQuery = (term) => '?' + new URLSearchParams({ term });
function sampleTimetable(selected) {
  return { grid: sampleGrid, sessions: sampleSessions.filter(session => selected.includes(session.department)) };
}

export async function getTimetable(term, signal) {
  const result = await withSample(
    () => api('/timetable' + termQuery(term), undefined, signal),
    sampleTimetable(departments.map(({ id }) => id)),
  );
  return { ...result.data, source: result.data.source || result.source, term };
}

// ---- Planning workspace -------------------------------------------------
// Sample rows mirror the API's shapes so the workspace stays explorable offline.
const sampleTermRows = [
  { term: historicalTerm, historical: true, preview_enabled: false },
  ...sampleTerms.map(term => ({ term, historical: false, preview_enabled: true })),
];
const sampleRooms = [
  ['AB1-G05', 'AB1', 'lecture', 60, true], ['AB1-203', 'AB1', 'lecture', 45, true], ['AB1-112', 'AB1', 'lecture', 40, false],
  ['AB2-104', 'AB2', 'lecture', 50, true], ['AB2-108', 'AB2', 'lecture', 40, false],
  ['AB2-CL-4', 'AB2', 'lab', 40, true, 'computer', 36], ['ELC-LAB', 'AB1', 'lab', 30, true, 'electronics', 24],
  ['EE-LAB-2', 'AB1', 'lab', 30, false, 'electrical', 20], ['AB1-POWER-LAB-G15', 'AB1', 'lab', 25, true, 'power', 12],
].map(([room_id, building_code, room_type, capacity, verified, lab_kind = null, working_stations = null]) =>
  ({ room_id, building_code, room_type, capacity, verified, lab_kind, working_stations }));
const samplePrograms = [
  ['CS', 'BCS', 8, 6, 7, 1, 0], ['CS', 'BSE', 6, 5, 5, 1, 0], ['CS', 'BAI', 4, 2, 3, 0, 1],
  ['EE', 'BEE', 8, 7, 8, 0, 0], ['PHY', 'BPH', 4, 3, 3, 1, 0], ['PHY', 'ELC', 12, 12, 12, 0, 0],
].map(([dept_code, program, cohorts, confirmed_counts, cohorts_with_allocations, cohorts_with_draft_references, cohorts_without_course_reference]) =>
  ({ dept_code, program, cohorts, confirmed_counts, cohorts_with_allocations, cohorts_with_draft_references, cohorts_without_course_reference }));
const sampleRollover = [
  ['BCS', 'BCS-2A', 'BCS-3A', 'promote'], ['BCS', 'BCS-2B', 'BCS-3B', 'promote'], ['BCS', 'BCS-8A', null, 'graduate'],
  ['BSE', 'BSE-4A', 'BSE-5A', 'promote'], ['BEE', 'BEE-6A', 'BEE-7A', 'promote'], ['BEE', 'BEE-7AB', null, 'review'],
  ['ELC', 'ELC-5A', 'ELC-6A', 'promote'], ['ELC', 'ELC-8A', null, 'graduate'], ['BPH', 'BPH-7/8', null, 'review'],
].map(([program, section_code, next_code, action], index) => ({ section_pk: index + 1, program, section_code, next_code, action }));

export const getHealth = signal => api('/health', undefined, signal);
export const getTermRows = signal => withSample(() => api('/terms', undefined, signal), sampleTermRows);
export const getRooms = signal => withSample(() => api('/rooms', undefined, signal), sampleRooms);
export const getPrograms = (signal, term) => withSample(
  () => api('/planning/programs?' + new URLSearchParams({ term }), undefined, signal), samplePrograms);
export const getRollover = (signal, key) => {
  const [previous, upcoming] = key.split('|');
  return withSample(() => api('/rollover?' + new URLSearchParams({ previous, upcoming }), undefined, signal), sampleRollover);
};
export const applyRollover = (previous, upcoming) => api('/rollover', { previous, upcoming });
export const addTerm = (season, year) => api('/terms', { season, year });

function waitForSample(signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) { reject(signal.reason); return; }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', abort);
      resolve();
    }, 850);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal?.addEventListener('abort', abort, { once: true });
  });
}

export async function generateTimetable(term, selected, signal) {
  const result = await withSample(
    () => api('/generate' + termQuery(term), { departments: selected }, signal),
    null,
  );
  if (result.source === 'live') return result.data;
  await waitForSample(signal);
  const sample = sampleTimetable(selected);
  const base = sample.sessions.find(session => session.department === 'EE');
  // Leave one example room collision in EE previews so the review and grid states are demonstrable.
  const sessions = base ? [...sample.sessions, { ...base, offering_id: 'sample-conflict', course_code: 'EEE231', title: 'Signals and Systems', sections: ['EE-2B'], teacher: sampleFaculty[5].full_name, teacher_id: sampleFaculty[5].teacher_id }] : sample.sessions;
  return { ...sample, sessions, term, source: 'sample', warnings: [] };
}
