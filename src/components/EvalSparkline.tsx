import { scoreToWinPct } from '../game/engine';
import type { HistoryEntry } from '../game/types';

interface EvalSparklineProps {
  history: HistoryEntry[];
  activePly: number;
  onSelectPly: (ply: number) => void;
}

export function EvalSparkline({ history, activePly, onSelectPly }: EvalSparklineProps) {
  if (history.length === 0) return null;

  const width = 260;
  const height = 46;
  const midY = height / 2;

  const values: number[] = [50];
  for (const h of history) {
    values.push(
      typeof h.scoreAfter === 'number' ? scoreToWinPct(h.scoreAfter) : 50,
    );
  }

  const stepX = values.length > 1 ? width / (values.length - 1) : width;
  const points = values.map((v, i) => ({
    x: i * stepX,
    y: height - (v / 100) * height,
  }));

  const areaPath = [
    `M 0 ${height}`,
    ...points.map((p) => `L ${p.x.toFixed(1)} ${p.y.toFixed(1)}`),
    `L ${points[points.length - 1].x.toFixed(1)} ${height}`,
    'Z',
  ].join(' ');

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const clampedIdx = Math.max(0, Math.min(activePly, points.length - 1));
  const activePt = points[clampedIdx];

  return (
    <div className="px-3 py-2 border-t border-white/[0.07]">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-11 w-full cursor-pointer overflow-hidden rounded bg-[#1d1b19]"
        role="img"
        aria-label="Графік оцінки партії"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
          const idx = Math.round(ratio * (values.length - 1));
          onSelectPly(idx);
        }}
      >
        <path d={areaPath} fill="#e8e6e1" opacity={0.9} />
        <line
          x1="0"
          y1={midY}
          x2={width}
          y2={midY}
          stroke="rgba(129, 182, 76, 0.45)"
          strokeWidth="0.8"
          strokeDasharray="3 2"
        />
        <path d={linePath} fill="none" stroke="#81b64c" strokeWidth="1.2" />
        <line
          x1={activePt.x}
          y1="0"
          x2={activePt.x}
          y2={height}
          stroke="#eb6150"
          strokeWidth="1.2"
        />
        <circle cx={activePt.x} cy={activePt.y} r="2.6" fill="#eb6150" />
      </svg>
    </div>
  );
}
