import { RotateCcw, Eye } from 'lucide-react';
import {
  CLASSIFICATION_META,
  type AccuracySummary,
  type EndReason,
  type GameStatus,
  type MoveClassification,
} from '../game/types';

interface GameOverModalProps {
  status: GameStatus;
  endReason?: EndReason;
  whiteName: string;
  blackName: string;
  accuracy: AccuracySummary;
  isOnline: boolean;
  rematchPending: boolean;
  opponentRematch: boolean;
  onReview: () => void;
  onNewGame: () => void;
  onClose: () => void;
}

const REASON_LABELS: Record<EndReason, string> = {
  no_pieces: 'Всі шашки знято',
  no_moves: 'Немає можливих ходів',
  checkmate: 'Шах і мат',
  stalemate: 'Пат',
  insufficient_material: 'Недостатньо фігур для мату',
  fifty_move: 'Правило 50 ходів',
  timeout: 'Закінчився час',
  resign: 'Здача',
  agreement: 'Нічия за згодою',
  repetition: 'Триразове повторення',
  quiet_draw: 'Нічия (15 тихих ходів дамок)',
  abandoned: 'Суперник покинув гру',
};

const DISPLAY_CLASSES: MoveClassification[] = [
  'brilliant',
  'great',
  'best',
  'inaccuracy',
  'mistake',
  'blunder',
];

export function GameOverModal({
  status,
  endReason,
  whiteName,
  blackName,
  accuracy,
  isOnline,
  rematchPending,
  opponentRematch,
  onReview,
  onNewGame,
  onClose,
}: GameOverModalProps) {
  const headline =
    status === 'white_win'
      ? 'Перемога білих'
      : status === 'black_win'
        ? 'Перемога чорних'
        : 'Нічия';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="game-over-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-lg border border-white/10 bg-[#262421] p-6 text-[#f2f0ec] shadow-2xl">
        <div className="text-center">
          <h2
            id="game-over-title"
            className="font-display text-2xl font-extrabold tracking-tight"
          >
            {headline}
          </h2>
          {endReason && (
            <p className="mt-1 text-sm text-[#9c9993]">{REASON_LABELS[endReason]}</p>
          )}
        </div>

        {/* Accuracy comparison (Chess.com style) */}
        <div className="mt-5 grid grid-cols-2 gap-3 rounded-md bg-[#1d1b19] p-4">
          <div className="flex flex-col items-center gap-1">
            <span className="max-w-full truncate text-xs font-medium text-[#bab7b1]">
              {whiteName}
            </span>
            <span className="font-mono text-2xl font-bold font-tabular text-[#f2f0ec]">
              {accuracy.white !== null ? `${accuracy.white.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[11px] text-[#8b8882]">Точність</span>
          </div>
          <div className="flex flex-col items-center gap-1 border-l border-white/[0.08]">
            <span className="max-w-full truncate text-xs font-medium text-[#bab7b1]">
              {blackName}
            </span>
            <span className="font-mono text-2xl font-bold font-tabular text-[#f2f0ec]">
              {accuracy.black !== null ? `${accuracy.black.toFixed(1)}%` : '—'}
            </span>
            <span className="text-[11px] text-[#8b8882]">Точність</span>
          </div>
        </div>

        {/* Classification breakdown */}
        <div className="mt-4 flex flex-col gap-1.5 text-xs">
          {DISPLAY_CLASSES.map((cls) => {
            const meta = CLASSIFICATION_META[cls];
            const wCount = accuracy.counts.w[cls];
            const bCount = accuracy.counts.b[cls];
            return (
              <div
                key={cls}
                className="flex items-center justify-between px-2 py-1 text-[#c4c0b9]"
              >
                <span className="w-8 text-center font-mono font-bold font-tabular">
                  {wCount}
                </span>
                <span className="flex items-center gap-1.5 font-medium">
                  <span
                    className="inline-flex h-4 min-w-[18px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold"
                    style={{ backgroundColor: meta.color, color: meta.textColor }}
                  >
                    {meta.symbol}
                  </span>
                  {meta.label}
                </span>
                <span className="w-8 text-center font-mono font-bold font-tabular">
                  {bCount}
                </span>
              </div>
            );
          })}
        </div>

        {/* Actions */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onReview}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#3c3934] px-4 py-2.5 text-sm font-bold text-[#f2f0ec] hover:bg-[#4b4741]"
          >
            <Eye className="h-4 w-4" />
            <span>Огляд партії</span>
          </button>
          <button
            type="button"
            data-start="true"
            onClick={onNewGame}
            disabled={isOnline && rematchPending}
            className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#81b64c] px-4 py-2.5 text-sm font-bold text-white shadow-[0_3px_0_#5c8532] hover:bg-[#90c35c] disabled:opacity-60"
          >
            <RotateCcw className="h-4 w-4" />
            <span>
              {isOnline
                ? rematchPending
                  ? 'Очікування…'
                  : opponentRematch
                    ? 'Прийняти реванш'
                    : 'Реванш'
                : 'Нова партія'}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
}
