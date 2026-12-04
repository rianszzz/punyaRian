import { formatPm25 } from '../../domain/bands';

const W = 122;
const H = 38;
const PAD = 4; // room for the end dot

/** PM2.5 of the latest minutes, oldest first. */
export function Sparkline({ values }: { values: number[] }) {
  if (values.length === 0) return <span className="trend-empty">Belum ada menit</span>;

  const min = Math.min(...values);
  const span = Math.max(Math.max(...values) - min, 1);
  const points = values.map((value, i) => ({
    x: values.length === 1 ? W - PAD : PAD + (i / (values.length - 1)) * (W - 2 * PAD),
    y: H - PAD - ((value - min) / span) * (H - 2 * PAD),
  }));
  const end = points.at(-1)!;

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`PM2.5 per menit, dari ${formatPm25(values[0]!)} ke ${formatPm25(values.at(-1)!)} µg/m³`}
    >
      <polyline
        points={points.map(({ x, y }) => `${x},${y}`).join(' ')}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={end.x} cy={end.y} r="3.5" fill="currentColor" />
    </svg>
  );
}
