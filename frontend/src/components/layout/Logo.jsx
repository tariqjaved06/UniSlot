/** UniSlot mark: a 3x3 timetable grid with one slot filled. */
export default function Logo({ size = 22 }) {
  return <svg className="logo" width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <rect x="1.5" y="1.5" width="21" height="21" rx="6" stroke="currentColor" strokeOpacity=".5" />
    <path d="M8.5 2v20M15.5 2v20M2 8.5h20M2 15.5h20" stroke="currentColor" strokeOpacity=".28" />
    <rect x="9.5" y="9.5" width="5" height="5" rx="1.2" fill="var(--accent)" />
  </svg>;
}
