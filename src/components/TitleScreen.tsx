import { useEffect, useState } from 'react';
import { Cpu, Users, Search } from 'lucide-react';
import { createInitialBoard } from '../game/rules';
import { createInitialChessBoard } from '../game/chessRules';
import { BOARD_THEMES, type GameKind, type RulesVariant } from '../game/types';
import { ChessPieceSvg } from './ChessPieces';

interface TitleScreenProps {
  onPlayAi: (gameKind: GameKind, rules: RulesVariant) => void;
  onOpenLobby: (gameKind: GameKind, rules: RulesVariant) => void;
  onOpenAnalysis: (gameKind: GameKind, rules: RulesVariant) => void;
  onlinePlayers: number;
}

type ModeChoice = 'ukr' | 'eng' | 'chess';

export function TitleScreen({
  onPlayAi,
  onOpenLobby,
  onOpenAnalysis,
  onlinePlayers,
}: TitleScreenProps) {
  const [tilt, setTilt] = useState({ x: 30, y: -12 });
  const [choice, setChoice] = useState<ModeChoice>('ukr');
  const gameKind: GameKind = choice === 'chess' ? 'chess' : 'checkers';
  const rules: RulesVariant = choice === 'eng' ? 'english' : 'ukrainian';

  const board = gameKind === 'chess' ? createInitialChessBoard() : createInitialBoard();
  const theme = BOARD_THEMES.classic;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        const activeTag = document.activeElement?.tagName;
        if (activeTag === 'BUTTON' || activeTag === 'INPUT' || activeTag === 'SELECT') return;
        e.preventDefault();
        onPlayAi(gameKind, rules);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onPlayAi, gameKind, rules]);

  return (
    <main
      className="relative flex min-h-screen w-full items-center justify-center overflow-hidden bg-[#302e2b] px-5 py-8 text-[#f2f0ec]"
      onPointerMove={(e) => {
        const rx = 28 + ((e.clientY / window.innerHeight) - 0.5) * 10;
        const ry = ((e.clientX / window.innerWidth) - 0.5) * 14;
        setTilt({ x: rx, y: ry });
      }}
    >
      <div className="mx-auto grid w-full max-w-[1060px] grid-cols-1 items-center gap-10 lg:grid-cols-[1.1fr_0.9fr] lg:gap-14">
        {/* Interactive lightweight CSS 3D centerpiece board */}
        <div className="flex items-center justify-center">
          <div className="board-stage-3d w-full max-w-[440px]">
            <div
              className="board-plane board-plane-3d board-frame-3d relative aspect-square w-full rounded-[8px] p-2.5"
              style={{
                backgroundColor: theme.frame,
                transform: `rotateX(${tilt.x.toFixed(1)}deg) rotateZ(${(tilt.y * 0.4).toFixed(1)}deg)`,
              }}
            >
              <div className="board-lip-bottom" aria-hidden="true" />
              <div className="grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[4px]">
                {board.map((row, r) =>
                  row.map((piece, c) => {
                    const dark = (r + c) % 2 === 1;
                    const isSampleHighlight =
                      gameKind === 'chess'
                        ? (r === 6 && c === 4) || (r === 4 && c === 4)
                        : (r === 5 && c === 2) || (r === 4 && c === 3);
                    const isSampleRed =
                      gameKind === 'chess' ? r === 6 && c === 3 : r === 5 && c === 6;

                    return (
                      <div
                        key={`${r}-${c}`}
                        className="relative flex items-center justify-center"
                        style={{
                          backgroundColor: isSampleRed
                            ? 'rgba(235, 97, 80, 0.85)'
                            : isSampleHighlight
                              ? dark
                                ? theme.lastMoveDark
                                : theme.lastMoveLight
                              : dark
                                ? theme.dark
                                : theme.light,
                        }}
                      >
                        {piece &&
                          (piece.chessType ? (
                            <div
                              className="flex h-full w-full items-center justify-center"
                              style={{
                                transform: 'translateY(-4px) rotateX(-18deg)',
                                transformOrigin: 'center bottom',
                              }}
                            >
                              <ChessPieceSvg type={piece.chessType} color={piece.color} />
                            </div>
                          ) : (
                            <div
                              className="h-[76%] w-[76%] rounded-full"
                              style={{
                                background:
                                  piece.color === 'w'
                                    ? 'radial-gradient(circle at 35% 30%, #ffffff 0%, #f1ece2 54%, #d1c7b4 100%)'
                                    : 'radial-gradient(circle at 35% 30%, #5c5750 0%, #312e2a 54%, #1a1816 100%)',
                                boxShadow:
                                  piece.color === 'w'
                                    ? '0 5px 0 #b4a790, 0 8px 12px rgba(0,0,0,0.45)'
                                    : '0 5px 0 #0d0c0b, 0 8px 12px rgba(0,0,0,0.6)',
                                transform: 'translateY(-2px) translateZ(6px)',
                              }}
                            />
                          ))}
                      </div>
                    );
                  }),
                )}
              </div>
              {/* Signature preview arrow */}
              <svg
                viewBox="0 0 100 100"
                className="pointer-events-none absolute inset-2.5 h-[calc(100%-20px)] w-[calc(100%-20px)]"
                aria-hidden="true"
              >
                {gameKind === 'chess' ? (
                  <polygon
                    points="54.6,80 57.9,80 57.9,62.5 60.4,62.5 56.25,55 52.1,62.5 54.6,62.5"
                    fill="rgba(129, 182, 76, 0.9)"
                  />
                ) : (
                  <polygon
                    points="32.4,69.9 30.1,67.6 38.8,58.9 36.8,56.9 44.2,55.8 43.1,63.2 41.1,61.2"
                    fill="rgba(129, 182, 76, 0.9)"
                  />
                )}
              </svg>
            </div>
          </div>
        </div>

        {/* Title lockup & clean mode actions */}
        <div className="flex flex-col items-start gap-6">
          <div className="flex items-center gap-3.5">
            <svg viewBox="0 0 48 48" className="h-12 w-12 shrink-0" aria-hidden="true">
              <circle cx="24" cy="27" r="17" fill="#5e8736" />
              <circle cx="24" cy="22" r="17" fill="#81b64c" />
              <circle
                cx="24"
                cy="22"
                r="12"
                fill="none"
                stroke="rgba(255,255,255,0.35)"
                strokeWidth="2"
              />
              <path
                d="M15 26L16.7 16.5L21.2 20.8L24 14L26.8 20.8L31.3 16.5L33 26H15Z"
                fill="#f2f0ec"
              />
            </svg>
            <h1 className="font-display text-5xl font-extrabold tracking-tight text-[#f2f0ec]">
              Дамка
            </h1>
          </div>

          <p className="max-w-md text-base leading-relaxed text-[#c4c0b9]">
            Надлегкі 2D та 3D шашки й шахи без важкої графіки: швидкий рушій
            аналізу, оцінювання ходів, стрілки, червоні премуви та гра в
            онлайн-лобі.
          </p>

          {/* Game + rules segmented toggle */}
          <div
            className="grid w-full max-w-sm grid-cols-3 gap-1 rounded-md bg-[#262421] p-1"
            role="tablist"
            aria-label="Вибір гри"
          >
            {(
              [
                { id: 'ukr', label: 'Шашки УКР' },
                { id: 'eng', label: 'Шашки ENG' },
                { id: 'chess', label: 'Шахи' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                role="tab"
                aria-selected={choice === opt.id}
                onClick={() => setChoice(opt.id)}
                className={`whitespace-nowrap rounded-[4px] px-2.5 py-2 text-xs font-bold transition-colors sm:text-sm ${
                  choice === opt.id
                    ? 'bg-[#3d3a35] text-[#f2f0ec] shadow-sm'
                    : 'text-[#9e9b95] hover:text-[#f2f0ec]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Primary actions */}
          <div className="flex w-full max-w-sm flex-col gap-3">
            <button
              type="button"
              data-start="true"
              onClick={() => onPlayAi(gameKind, rules)}
              className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#81b64c] px-5 py-3.5 font-display text-lg font-bold text-white shadow-[0_4px_0_#5c8532] transition-all hover:bg-[#90c35c] active:translate-y-[2px] active:shadow-[0_2px_0_#5c8532]"
            >
              <Cpu className="h-5 w-5 shrink-0" />
              <span className="whitespace-nowrap">Грати проти комп’ютера</span>
            </button>

            <button
              type="button"
              onClick={() => onOpenLobby(gameKind, rules)}
              className="flex w-full items-center justify-center gap-3 rounded-lg bg-[#3c3934] px-5 py-3 font-display text-base font-bold text-[#f2f0ec] shadow-[0_3px_0_#211f1c] transition-all hover:bg-[#49453f] active:translate-y-[1px]"
            >
              <Users className="h-5 w-5 shrink-0" />
              <span className="whitespace-nowrap">
                Онлайн лобі {onlinePlayers > 0 ? `(${onlinePlayers})` : ''}
              </span>
            </button>

            <button
              type="button"
              onClick={() => onOpenAnalysis(gameKind, rules)}
              className="flex w-full items-center justify-center gap-2.5 rounded-lg border border-white/10 bg-transparent px-5 py-2.5 text-sm font-semibold text-[#c4c0b9] transition-colors hover:bg-white/[0.06] hover:text-[#f2f0ec]"
            >
              <Search className="h-4 w-4 shrink-0" />
              <span className="whitespace-nowrap">Вільний аналіз дошки</span>
            </button>
          </div>

          <p className="text-xs text-[#8b8882]">
            ПКМ — червона мітка · ПКМ + перетягнути — стрілка · Хід під час черги суперника — премув
          </p>
        </div>
      </div>
    </main>
  );
}
