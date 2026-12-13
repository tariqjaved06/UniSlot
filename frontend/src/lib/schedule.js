export const sessionKey = session => [session.offering_id, session.session_no, session.lab_group].join('-');
export const clock = time => time.slice(0, 5);
export const electiveName = (session, section) => session.elective_labels?.[section] || session.elective_label;

// A shared, code-only lab keeps its room ID even when the subject changes.
export function subjectLabName(session) {
  const unnamed = /^(?:AB\d-CL-\d+|PHY-CL-\d+|AB1-(?:LAB-PENDING|ELEC-LAB|EE-CL|LAB)-\d+)$/i;
  if (session.elective_status === 'reserved' || session.component !== 'Lab' || !session.title || !unnamed.test(session.room_id)) return null;
  return /\b(?:lab|laboratory)$/i.test(session.title) ? session.title : `${session.title} Lab`;
}

export function findClashes(sessions) {
  const byDay = Map.groupBy ? Map.groupBy(sessions, session => session.day) : new Map();
  if (!Map.groupBy) {
    for (const session of sessions) {
      if (!byDay.has(session.day)) byDay.set(session.day, []);
      byDay.get(session.day).push(session);
    }
  }
  const clashes = [];
  for (const day of byDay.values()) {
    day.forEach((first, index) => {
      for (const second of day.slice(index + 1)) {
        if (first.end_slot < second.start_slot || second.end_slot < first.start_slot) continue;
        const sharedSections = first.sections.filter(section => second.sections.includes(section));
        const reasons = [
          first.room_verified !== false && second.room_verified !== false && first.room_id && first.room_id === second.room_id && 'Room ' + first.room_id,
          first.teacher_id != null && first.teacher_id === second.teacher_id && 'Instructor ' + first.teacher,
          ...sharedSections.map(section => 'Section ' + section),
        ].filter(Boolean);
        if (reasons.length) clashes.push({
          ids: [sessionKey(first), sessionKey(second)],
          description: first.day + ' ' + clock(first.start_slot >= second.start_slot ? first.start_time : second.start_time) + ' · ' + (electiveName(first) || first.course_code) + ' / ' + (electiveName(second) || second.course_code) + ' · ' + reasons.join(', '),
        });
      }
    });
  }
  return clashes;
}

export function exportSchedule(sessions, term) {
  const rows = [['Day', 'Start', 'End', 'Course', 'Title', 'Component', 'Sections', 'Instructor', 'Room', 'Lab name', 'Elective slot', 'Elective status'],
    ...sessions.map(s => [s.day, clock(s.start_time), clock(s.end_time), s.elective_status === 'reserved' ? '' : s.course_code,
      s.title, s.component, s.sections.join(', '), s.teacher, s.room_id, subjectLabName(s), electiveName(s),
      s.elective_status || (s.proposed_elective_intake ? 'Proposed' : '')])];
  const cell = value => '"' + String(value ?? '').replace(/^(\s*[=+@-]|[\t\r\n])/, "'$&").replaceAll('"', '""') + '"';
  const csv = rows.map(row => row.map(cell).join(',')).join('\r\n');
  const url = URL.createObjectURL(new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'unislot-' + term.toLowerCase().replaceAll(' ', '-') + '.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
