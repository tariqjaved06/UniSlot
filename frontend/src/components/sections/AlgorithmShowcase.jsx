import { Stagger, StaggerItem } from '../motion';
import { trackPointer } from '../../hooks/usePointerSpotlight';

/* Each card pairs a technique from backend/app/scheduling with a small looping diagram. */
const techniques = [
  {
    id: 'csp', tag: 'Search', title: 'Backtracking CSP',
    body: 'Every lecture or lab is a variable; its domain is every legal day, start slot and room. The solver assigns one at a time and steps back the moment a choice leads to a dead end.',
    art: 'tree',
  },
  {
    id: 'mrv', tag: 'Variable order', title: 'MRV + degree heuristic',
    body: 'The next session to place is the one with the fewest remaining options, ties broken by how many other sessions it competes with. Hard cases are settled first.',
    art: 'bars',
  },
  {
    id: 'fc', tag: 'Propagation', title: 'Forward checking on bitmasks',
    body: 'Domains are stored as integer bitmasks. After each assignment, clashing values are struck from every neighbour with a single AND-NOT, and empty domains trigger an early backtrack.',
    art: 'bits',
  },
  {
    id: 'lcv', tag: 'Value order', title: 'Least-constraining value',
    body: 'Candidate placements are tried in the order that removes the fewest options from other sessions, then by a soft cost that avoids edge-of-day and lunch-hour slots.',
    art: 'rank',
  },
  {
    id: 'repair', tag: 'Draft mode', title: 'Multi-start greedy + ejection chains',
    body: 'Full-department drafts run six greedy orderings, keep the best, then try to rescue unplaced sessions by relocating up to two blocking sessions within a bounded search budget.',
    art: 'chain',
  },
  {
    id: 'staff', tag: 'Staffing', title: 'Constrained instructor allocation',
    body: 'Instructors are matched to course loads with the same MRV-style search, respecting weekly slot availability and the two- or three-subject limit per teacher.',
    art: 'match',
  },
];

function Art({ kind }) {
  if (kind === 'tree') return <svg viewBox="0 0 200 96" className="algo-art algo-tree" aria-hidden="true">
    <path className="edge" d="M100 10 L52 44 M100 10 L148 44 M52 44 L28 80 M52 44 L76 80 M148 44 L124 80 M148 44 L172 80" />
    <path className="path-ok" d="M100 10 L148 44 L124 80" />
    <path className="path-bad" d="M100 10 L52 44 L28 80" />
    {[[100, 10], [52, 44], [148, 44], [28, 80], [76, 80], [124, 80], [172, 80]].map(([cx, cy], index) => <circle key={index} cx={cx} cy={cy} r="5" />)}
  </svg>;
  if (kind === 'bars') return <div className="algo-art algo-bars" aria-hidden="true">
    {[78, 46, 92, 18, 64].map((width, index) => <span key={index} style={{ '--w': width + '%', '--i': index }} data-pick={width === 18 || undefined} />)}
  </div>;
  if (kind === 'bits') return <div className="algo-art algo-bits" aria-hidden="true">
    {Array.from({ length: 24 }, (_, index) => <span key={index} style={{ '--i': index }} data-off={[1, 4, 5, 9, 12, 13, 17, 20, 22].includes(index) || undefined} />)}
  </div>;
  if (kind === 'rank') return <div className="algo-art algo-rank" aria-hidden="true">
    {['Tue 10:00 · AB2-104', 'Wed 11:30 · AB1-203', 'Mon 08:30 · AB1-G05'].map((label, index) => <span key={label} style={{ '--i': index }}><b className="mono">{index + 1}</b>{label}</span>)}
  </div>;
  if (kind === 'chain') return <div className="algo-art algo-chain" aria-hidden="true">
    <span className="chain-slot">A</span><span className="chain-arrow" /><span className="chain-slot">B</span><span className="chain-arrow" /><span className="chain-slot free">free</span>
  </div>;
  return <div className="algo-art algo-match" aria-hidden="true">
    {['CSC211', 'EEE241', 'PHY201'].map((code, index) => <span key={code} style={{ '--i': index }}><b className="mono">{code}</b><i /><em>T{index + 1}</em></span>)}
  </div>;
}

export default function AlgorithmShowcase() {
  return <Stagger className="algo-grid" stagger={0.09}>
    {techniques.map(item => <StaggerItem as="article" key={item.id} className="algo-card spotlight" onPointerMove={trackPointer}>
      <Art kind={item.art} />
      <p className="tag">{item.tag}</p>
      <h3>{item.title}</h3>
      <p>{item.body}</p>
    </StaggerItem>)}
  </Stagger>;
}
