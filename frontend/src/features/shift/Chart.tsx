import { MINUTE_MS, type Minute } from '../../domain/average';
import { bandOf, BAND_COPY, formatPm25 } from '../../domain/bands';
import type { Peak } from '../../domain/summary';
import { clock } from './format';

// viewBox = the card's inner width on a 390 px phone, so text renders 1:1 there.
const W = 348;
const LEFT = 48;
const RIGHT = 322;
const TOP = 32;
const BOTTOM = 164;
const GUIDES = [15.5, 55.5]; // F-04

export function Chart({ series, peak }: { series: Minute[]; peak: Peak }) {
  const first = series[0]!.t;
  const last = series.at(-1)!.t;
  const span = last - first;
  const max = Math.max(70, peak.pm25 * 1.1);
  const x = (t: number) => (span ? LEFT + ((t - first) / span) * (RIGHT - LEFT) : (LEFT + RIGHT) / 2);
  const y = (value: number) => BOTTOM - (value / max) * (BOTTOM - TOP);
  // A gap in the data is a gap in the line. "h0" leaves a dot for a lone minute.
  const line = series
    .map((m, i) => {
      const point = `${x(m.t).toFixed(1)} ${y(m.pm25).toFixed(1)}`;
      return i && m.t - series[i - 1]!.t < 2 * MINUTE_MS ? `L${point}` : `M${point}h0`;
    })
    .join('');
  const ticks = Math.min(5, Math.floor(span / MINUTE_MS) + 1);
  const px = x(peak.t);
  const py = y(peak.pm25);
  const calloutX = Math.min(Math.max(px, LEFT + 6), RIGHT - 10);

  return (
    <>
      <svg
        className="sh-chart"
        viewBox={`0 0 ${W} 200`}
        role="img"
        aria-label={
          `Grafik PM2.5 dari ${clock(first)} sampai ${clock(last)}. ` +
          `Puncak ${formatPm25(peak.pm25)} µg/m³ (${BAND_COPY[bandOf(peak.pm25)].label}) pada ${clock(peak.t)}. ` +
          'Garis batas 15,5 dan 55,5.'
        }
      >
        <linearGradient id="sh-brand-fill">
          <stop offset="0" className="sh-stop-a" />
          <stop offset="1" className="sh-stop-b" />
        </linearGradient>
        {GUIDES.map((value) => (
          <g key={value}>
            <path className="sh-guide" d={`M${LEFT} ${y(value)}H${RIGHT + 4}`} />
            {/* A very high peak squeezes the guides: keep the two labels apart. */}
            <text x="10" y={Math.max(y(value), value < 55.5 ? y(55.5) + 13 : 0) + 4}>
              {formatPm25(value)}
            </text>
          </g>
        ))}
        <rect className="sh-peak-zone" x={px - 18} y={py - 14} width="36" height={BOTTOM - py + 14} rx="10" />
        <path className="sh-peak-mark" d={`M${px} ${py}V${BOTTOM}`} />
        <path className="sh-line" d={line} />
        <circle className="sh-dot" cx={px} cy={py} r="5" />
        <rect x={calloutX - 25} y={py - 30} width="50" height="22" rx="11" fill="url(#sh-brand-fill)" />
        <text className="sh-callout" x={calloutX} y={py - 14.5} textAnchor="middle">
          {formatPm25(peak.pm25)}
        </text>
        {Array.from({ length: ticks }, (_, i) => {
          const t = first + (ticks > 1 ? (span * i) / (ticks - 1) : 0);
          return (
            <text key={i} x={x(t)} y="190" textAnchor="middle">
              {clock(t)}
            </text>
          );
        })}
      </svg>
      <div className="sr-only">
        <table>
          <caption>PM2.5 per menit</caption>
          <thead>
            <tr>
              <th scope="col">Waktu</th>
              <th scope="col">PM2.5 (µg/m³)</th>
              <th scope="col">Band</th>
            </tr>
          </thead>
          <tbody>
            {series.map((m) => (
              <tr key={m.t}>
                <td>{clock(m.t)}</td>
                <td>{formatPm25(m.pm25)}</td>
                <td>{BAND_COPY[m.band].label}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
