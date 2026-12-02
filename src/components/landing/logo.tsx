/** Outline of the V in a 24×24 box; shared by the SVG mark and the extruded 3D mark. */
export const MARK_POINTS = [
  [2, 3],
  [7.2, 3],
  [12, 15.6],
  [16.8, 3],
  [22, 3],
  [14.4, 21],
  [9.6, 21],
] as const;

const PATH = `M${MARK_POINTS.map(([x, y]) => `${x} ${y}`).join("L")}z`;

export function Mark({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={PATH} />
      <rect x="10.4" y="0" width="3.2" height="3.2" />
    </svg>
  );
}

export function Logo({ className, style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <a className={["logo", className].filter(Boolean).join(" ")} href="#top" aria-label="Vilopran home" style={style}>
      <Mark />
      Vilopran
    </a>
  );
}
