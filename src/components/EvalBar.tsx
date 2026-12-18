import { formatEvalScore, scoreToWinPct } from '../game/engine';

interface EvalBarProps {
  score: number;
  mateIn?: number;
  flipped: boolean;
}

export function EvalBar({ score, mateIn, flipped }: EvalBarProps) {
  const whitePct = scoreToWinPct(score);
  // Clamp visually so a sliver of the losing side stays legible unless exact forced win
  const visualWhitePct =
    Math.abs(score) >= 9000 ? (score > 0 ? 100 : 0) : Math.max(4, Math.min(96, whitePct));
  const label = formatEvalScore(score, mateIn);
  const whiteWinning = score >= 0;

  return (
    <div
      className="relative flex h-full w-7 shrink-0 select-none overflow-hidden rounded-[4px] bg-[#3f3d39] shadow-inner sm:w-8"
      aria-label={`Оцінка позиції: ${label}`}
      role="status"
    >
      {/* White bar anchored at bottom when not flipped, top when flipped */}
      <div
        className="w-full transition-transform duration-300 ease-out"
        style={{
          height: '100%',
          backgroundColor: '#f1f0ec',
          transformOrigin: flipped ? 'top center' : 'bottom center',
          transform: `scaleY(${visualWhitePct / 100})`,
        }}
      />
      <span
        className={`pointer-events-none absolute inset-x-0 text-center font-mono text-[10px] font-bold leading-none font-tabular ${
          whiteWinning
            ? flipped
              ? 'top-1.5 text-[#302e2b]'
              : 'bottom-1.5 text-[#302e2b]'
            : flipped
              ? 'bottom-1.5 text-[#f1f0ec]'
              : 'top-1.5 text-[#f1f0ec]'
        }`}
      >
        {label}
      </span>
    </div>
  );
}
