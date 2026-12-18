import type { Color } from '../game/types';

interface PlayerBarProps {
  name: string;
  subtitle?: string;
  color: Color;
  capturedCount: number;
  materialLead: number;
  clockMs: number | null;
  isTurn: boolean;
  isThinking?: boolean;
  connected?: boolean;
}

function formatClock(ms: number): string {
  const clamped = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function PlayerBar({
  name,
  subtitle,
  color,
  capturedCount,
  materialLead,
  clockMs,
  isTurn,
  isThinking,
  connected = true,
}: PlayerBarProps) {
  const initial = (name.trim()[0] ?? '?').toUpperCase();
  const isLowTime = clockMs !== null && clockMs > 0 && clockMs <= 15_000;
  const isZero = clockMs !== null && clockMs <= 0;

  return (
    <div className="flex items-center justify-between gap-3 py-1.5 min-h-[44px]">
      <div className="flex items-center gap-2.5 min-w-0">
        <div
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[5px] font-display text-sm font-bold shadow-sm ${
            color === 'w'
              ? 'bg-[#e9e6de] text-[#282623]'
              : 'bg-[#1c1a18] text-[#e9e6de] ring-1 ring-white/15'
          } ${isTurn ? 'ring-2 ring-[#81b64c]' : ''}`}
          aria-hidden="true"
        >
          {initial}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="truncate text-sm font-semibold text-[#f2f0ec]">
              {name}
            </span>
            {subtitle && (
              <span className="shrink-0 text-xs text-[#9c9993] font-tabular">
                {subtitle}
              </span>
            )}
            {!connected && (
              <span className="shrink-0 text-xs font-medium text-[#eb6150]">
                офлайн
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-[#9c9993] font-tabular">
            <span>Взято: {capturedCount}</span>
            {materialLead > 0 && (
              <span className="font-semibold text-[#81b64c]">+{materialLead}</span>
            )}
            {isThinking && (
              <span className="text-[#c5c1ba]">думає…</span>
            )}
          </div>
        </div>
      </div>

      {clockMs !== null && (
        <div
          className={`shrink-0 rounded-[4px] px-3 py-1.5 font-mono text-base font-bold font-tabular tracking-tight transition-colors ${
            isZero
              ? 'bg-[#eb6150] text-white'
              : isLowTime && isTurn
                ? 'bg-[#b33a2c] text-white'
                : isTurn
                  ? color === 'w'
                    ? 'bg-[#f2f0ec] text-[#262421]'
                    : 'bg-[#191715] text-[#f2f0ec] ring-1 ring-white/20'
                  : 'bg-[#262421] text-[#8d8a84]'
          }`}
          aria-label={`Час ${name}: ${formatClock(clockMs)}`}
        >
          {formatClock(clockMs)}
        </div>
      )}
    </div>
  );
}
