import React, { useMemo, useRef, useState } from 'react';
import {
  BOARD_SIZE,
  getPremoveTargets,
  sameSquare,
  squareToAlgebraic,
} from '../game/rules';
import { getChessPremoveTargets } from '../game/chessRules';
import {
  BOARD_THEMES,
  CLASSIFICATION_META,
  type AnnotationColor,
  type ArrowAnnotation,
  type Board as BoardMatrix,
  type BoardMode,
  type BoardTheme,
  type ChessPieceType,
  type Color,
  type GameKind,
  type Move,
  type MoveClassification,
  type Piece,
  type Premove,
  type RulesVariant,
  type Square,
  type SquareHighlight,
} from '../game/types';
import { AnnotationLayer } from './AnnotationLayer';
import { ChessPieceSvg } from './ChessPieces';

interface BoardProps {
  board: BoardMatrix;
  gameKind?: GameKind;
  rules: RulesVariant;
  mode: BoardMode;
  tiltDeg: number;
  theme: BoardTheme;
  flipped: boolean;
  /** The side the local user controls right now (null = spectator or free analysis both sides) */
  controlledColor: Color | 'both' | null;
  turn: Color;
  /** False when browsing past history or game is over */
  interactive: boolean;
  legalMoves: Move[];
  lastMove: Move | null;
  checkSquare?: Square | null;
  lastClassification?: MoveClassification;
  premove: Premove | null;
  engineBestMove: Move | null;
  previewMove: Move | null;
  onMove: (from: Square, to: Square) => void;
  onSetPremove: (premove: Premove | null) => void;
}

const CHESS_PIECE_NAMES: Record<ChessPieceType, [string, string]> = {
  p: ['білий пішак', 'чорний пішак'],
  n: ['білий кінь', 'чорний кінь'],
  b: ['білий слон', 'чорний слон'],
  r: ['біла тура', 'чорна тура'],
  q: ['білий ферзь', 'чорний ферзь'],
  k: ['білий король', 'чорний король'],
};

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const HIGHLIGHT_BG: Record<AnnotationColor, string> = {
  red: 'rgba(235, 97, 80, 0.78)',
  green: 'rgba(129, 182, 76, 0.78)',
  orange: 'rgba(255, 170, 0, 0.76)',
  blue: 'rgba(82, 176, 220, 0.76)',
};

function getAnnotationColor(e: React.MouseEvent | React.PointerEvent, isArrow: boolean): AnnotationColor {
  if (e.shiftKey) return 'green';
  if (e.altKey) return 'blue';
  if (e.ctrlKey || e.metaKey) return isArrow ? 'red' : 'orange';
  return isArrow ? 'orange' : 'red';
}

function PieceVisual({
  piece,
  mode,
  tiltDeg = 30,
  selected,
  isCaptureRequired,
  isDragged,
}: {
  piece: Piece;
  mode: BoardMode;
  tiltDeg?: number;
  selected: boolean;
  isCaptureRequired: boolean;
  isDragged: boolean;
}) {
  if (piece.chessType) {
    const is3d = mode === '3d';
    const counterTilt = is3d ? Math.round(-tiltDeg * 0.65) : 0;
    return (
      <div
        className={`relative flex h-full w-full items-center justify-center transition-transform duration-150 ${
          isDragged ? 'opacity-30' : 'opacity-100'
        }`}
        style={{
          transform: is3d
            ? `translateY(${selected ? -10 : -5}px) rotateX(${counterTilt}deg) scale(${
                selected ? 1.08 : 1.04
              })`
            : selected
              ? 'translateY(-3px) scale(1.06)'
              : 'none',
          transformOrigin: 'center bottom',
        }}
      >
        <ChessPieceSvg type={piece.chessType} color={piece.color} />
      </div>
    );
  }

  const isWhite = piece.color === 'w';
  const is3d = mode === '3d';

  const topGradient = isWhite
    ? 'radial-gradient(circle at 35% 30%, #ffffff 0%, #f1ece2 52%, #d4cbba 100%)'
    : 'radial-gradient(circle at 35% 30%, #5c5750 0%, #312e2a 54%, #1a1816 100%)';

  const rimColor = isWhite ? '#b9ae98' : '#0f0e0c';
  const innerRingColor = isWhite
    ? 'rgba(120, 108, 90, 0.35)'
    : 'rgba(255, 255, 255, 0.14)';

  const boxShadow = is3d
    ? isWhite
      ? `0 6px 0 ${rimColor}, 0 9px 14px rgba(0,0,0,0.48)`
      : `0 6px 0 ${rimColor}, 0 9px 14px rgba(0,0,0,0.62)`
    : isWhite
      ? `0 3px 0 ${rimColor}, 0 4px 8px rgba(0,0,0,0.35)`
      : `0 3px 0 ${rimColor}, 0 4px 8px rgba(0,0,0,0.45)`;

  return (
    <div
      className={`checker-disc relative flex h-[78%] w-[78%] items-center justify-center rounded-full select-none ${
        is3d ? 'checker-disc-3d' : ''
      } ${is3d && piece.king ? 'checker-king-3d' : ''} ${
        selected ? 'checker-disc-selected' : ''
      } ${isDragged ? 'opacity-30' : 'opacity-100'}`}
      style={{
        background: topGradient,
        boxShadow,
      }}
    >
      {/* Classic concentric groove ring */}
      <div
        className="pointer-events-none flex h-[72%] w-[72%] items-center justify-center rounded-full"
        style={{
          border: `2px solid ${innerRingColor}`,
          boxShadow: isWhite
            ? 'inset 0 1px 2px rgba(0,0,0,0.12)'
            : 'inset 0 1px 2px rgba(0,0,0,0.5)',
        }}
      >
        {piece.king && (
          <svg
            viewBox="0 0 24 24"
            className="h-[72%] w-[72%] drop-shadow-sm"
            aria-hidden="true"
          >
            <path
              d="M3 17.5L4.8 7.8L9.2 12L12 5.5L14.8 12L19.2 7.8L21 17.5H3Z"
              fill={isWhite ? '#c9931c' : '#f2c14e'}
              stroke={isWhite ? '#7a5407' : '#8a6209'}
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            <rect
              x="3.5"
              y="18"
              width="17"
              height="2.1"
              rx="1"
              fill={isWhite ? '#9c6d0d' : '#d6a432'}
            />
          </svg>
        )}
      </div>

      {/* Subtle amber outline on pieces that have a mandatory capture */}
      {isCaptureRequired && (
        <div
          className="pointer-events-none absolute -inset-[3px] rounded-full"
          style={{
            border: '2px solid rgba(245, 166, 35, 0.85)',
          }}
        />
      )}
    </div>
  );
}

export function Board({
  board,
  gameKind = 'checkers',
  rules,
  mode,
  tiltDeg,
  theme,
  flipped,
  controlledColor,
  turn,
  interactive,
  legalMoves,
  lastMove,
  checkSquare,
  lastClassification,
  premove,
  engineBestMove,
  previewMove,
  onMove,
  onSetPremove,
}: BoardProps) {
  const boardRef = useRef<HTMLDivElement>(null);
  const justSelectedRef = useRef<Square | null>(null);
  const [selected, setSelected] = useState<Square | null>(null);
  const [userArrows, setUserArrows] = useState<ArrowAnnotation[]>([]);
  const [highlights, setHighlights] = useState<SquareHighlight[]>([]);
  const [rightDragStart, setRightDragStart] = useState<{
    square: Square;
    color: AnnotationColor;
  } | null>(null);
  const [draftArrow, setDraftArrow] = useState<ArrowAnnotation | null>(null);

  const [dragState, setDragState] = useState<{
    from: Square;
    piece: Piece;
    x: number;
    y: number;
  } | null>(null);

  const themeColors = BOARD_THEMES[theme];

  const isMyTurn =
    interactive &&
    controlledColor !== null &&
    (controlledColor === 'both' || controlledColor === turn);

  const canPremove =
    interactive &&
    controlledColor !== null &&
    controlledColor !== 'both' &&
    controlledColor !== turn;

  const isChess = gameKind === 'chess';

  const hasMandatoryCapture = useMemo(
    () => !isChess && isMyTurn && legalMoves.some((m) => m.captures.length > 0),
    [isChess, isMyTurn, legalMoves],
  );

  const capturePieceKeys = useMemo(() => {
    const s = new Set<string>();
    if (!hasMandatoryCapture) return s;
    for (const m of legalMoves) {
      if (m.captures.length > 0) s.add(`${m.from.r},${m.from.c}`);
    }
    return s;
  }, [hasMandatoryCapture, legalMoves]);

  const targetSquares = useMemo(() => {
    if (!selected) return new Map<string, 'quiet' | 'capture' | 'premove'>();
    const map = new Map<string, 'quiet' | 'capture' | 'premove'>();
    if (isMyTurn) {
      for (const m of legalMoves) {
        if (sameSquare(m.from, selected)) {
          map.set(`${m.to.r},${m.to.c}`, m.captures.length > 0 ? 'capture' : 'quiet');
        }
      }
    } else if (canPremove) {
      const p = board[selected.r]?.[selected.c];
      if (p && p.color === controlledColor) {
        const list = isChess
          ? getChessPremoveTargets(board, selected)
          : getPremoveTargets(board, selected, rules);
        for (const t of list) {
          map.set(`${t.r},${t.c}`, 'premove');
        }
      }
    }
    return map;
  }, [selected, isMyTurn, canPremove, legalMoves, board, controlledColor, rules, isChess]);

  function clearAnnotations(): void {
    if (userArrows.length > 0) setUserArrows([]);
    if (highlights.length > 0) setHighlights([]);
  }

  function getSquareFromPoint(clientX: number, clientY: number): Square | null {
    const el = document.elementFromPoint(clientX, clientY);
    const btn = el?.closest<HTMLElement>('[data-square]');
    if (!btn?.dataset.square) return null;
    const [rStr, cStr] = btn.dataset.square.split(',');
    const r = Number(rStr);
    const c = Number(cStr);
    if (Number.isNaN(r) || Number.isNaN(c)) return null;
    return { r, c };
  }

  function handleLeftClickSquare(sq: Square): void {
    clearAnnotations();
    // Prevent the click event following pointerdown from immediately toggling off a freshly selected square
    if (sameSquare(justSelectedRef.current, sq)) {
      justSelectedRef.current = null;
      return;
    }
    justSelectedRef.current = null;

    if (!interactive || controlledColor === null) return;

    const piece = board[sq.r]?.[sq.c];
    const targetKind = targetSquares.get(`${sq.r},${sq.c}`);

    if (selected && targetKind) {
      if (isMyTurn) {
        onMove(selected, sq);
        setSelected(null);
        return;
      }
      if (canPremove) {
        onSetPremove({ from: selected, to: sq });
        setSelected(null);
        return;
      }
    }

    if (piece) {
      const ownPiece =
        controlledColor === 'both' ? piece.color === turn : piece.color === controlledColor;
      if (ownPiece && (isMyTurn || canPremove)) {
        setSelected(sameSquare(selected, sq) ? null : sq);
        return;
      }
    }

    setSelected(null);
    if (premove) {
      onSetPremove(null);
    }
  }

  function handlePointerDown(e: React.PointerEvent, sq: Square): void {
    if (e.button === 2) {
      e.preventDefault();
      // Right-click cancels premove like Chess.com
      if (premove) {
        onSetPremove(null);
        setSelected(null);
        return;
      }
      const color = getAnnotationColor(e, false);
      setRightDragStart({ square: sq, color });
      setDraftArrow(null);
      return;
    }

    if (e.button !== 0) return;

    const piece = board[sq.r]?.[sq.c];
    if (piece && interactive && controlledColor !== null) {
      const ownPiece =
        controlledColor === 'both' ? piece.color === turn : piece.color === controlledColor;
      if (ownPiece && (isMyTurn || canPremove)) {
        if (!sameSquare(selected, sq)) {
          justSelectedRef.current = sq;
          setSelected(sq);
        }
        setDragState({ from: sq, piece, x: e.clientX, y: e.clientY });
      }
    }
  }

  function handlePointerMove(e: React.PointerEvent): void {
    if (rightDragStart) {
      const over = getSquareFromPoint(e.clientX, e.clientY);
      if (over && !sameSquare(over, rightDragStart.square)) {
        setDraftArrow({
          from: rightDragStart.square,
          to: over,
          color: getAnnotationColor(e, true),
        });
      } else {
        setDraftArrow(null);
      }
      return;
    }

    if (dragState) {
      setDragState((prev) => (prev ? { ...prev, x: e.clientX, y: e.clientY } : null));
    }
  }

  function handlePointerUp(e: React.PointerEvent): void {
    if (e.button === 2 && rightDragStart) {
      const over = getSquareFromPoint(e.clientX, e.clientY);
      if (over && !sameSquare(over, rightDragStart.square)) {
        const arrowColor = getAnnotationColor(e, true);
        setUserArrows((prev) => {
          const idx = prev.findIndex(
            (a) =>
              sameSquare(a.from, rightDragStart.square) &&
              sameSquare(a.to, over) &&
              a.color === arrowColor,
          );
          if (idx >= 0) {
            return prev.filter((_, i) => i !== idx);
          }
          return [
            ...prev.filter(
              (a) =>
                !(
                  sameSquare(a.from, rightDragStart.square) &&
                  sameSquare(a.to, over)
                ),
            ),
            { from: rightDragStart.square, to: over, color: arrowColor },
          ];
        });
      } else if (over) {
        const hlColor = getAnnotationColor(e, false);
        setHighlights((prev) => {
          const existing = prev.find((h) => sameSquare(h.square, over));
          if (existing && existing.color === hlColor) {
            return prev.filter((h) => !sameSquare(h.square, over));
          }
          return [
            ...prev.filter((h) => !sameSquare(h.square, over)),
            { square: over, color: hlColor },
          ];
        });
      }
      setRightDragStart(null);
      setDraftArrow(null);
      return;
    }

    if (dragState) {
      const over = getSquareFromPoint(e.clientX, e.clientY);
      const from = dragState.from;
      setDragState(null);

      if (over && !sameSquare(over, from)) {
        clearAnnotations();
        if (isMyTurn) {
          onMove(from, over);
          setSelected(null);
        } else if (canPremove) {
          const validPremove = (
            isChess
              ? getChessPremoveTargets(board, from)
              : getPremoveTargets(board, from, rules)
          ).some((t) => sameSquare(t, over));
          if (validPremove) {
            onSetPremove({ from, to: over });
            setSelected(null);
          }
        }
      }
    }
  }

  const rows = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
  const cols = flipped ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];

  const is3d = mode === '3d';
  const boardTransform = is3d
    ? `scale(0.87) rotateX(${Math.max(12, Math.min(44, tiltDeg))}deg) translateZ(0px)`
    : 'scale(1) rotateX(0deg) translateZ(0px)';

  return (
    <div
      className={`relative w-full select-none ${is3d ? 'board-stage-3d py-3' : ''}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerLeave={() => {
        if (dragState) setDragState(null);
        if (rightDragStart) {
          setRightDragStart(null);
          setDraftArrow(null);
        }
      }}
    >
      <div
        className={`board-plane relative aspect-square w-full rounded-[6px] ${
          is3d ? 'board-plane-3d board-frame-3d' : 'board-plane-2d shadow-xl'
        }`}
        style={{
          transform: boardTransform,
          padding: is3d ? '8px' : '0px',
          backgroundColor: is3d ? themeColors.frame : 'transparent',
        }}
      >
        {/* Lightweight wooden/slate 3D thickness edge */}
        {is3d && <div className="board-lip-bottom" aria-hidden="true" />}

        <div
          ref={boardRef}
          className="relative grid h-full w-full grid-cols-8 grid-rows-8 overflow-hidden rounded-[4px]"
          data-testid="checkers-board"
          data-mode={mode}
        >
          {rows.map((r, visualRowIdx) =>
            cols.map((c, visualColIdx) => {
              const sq: Square = { r, c };
              const dark = (r + c) % 2 === 1;
              const piece = board[r][c];
              const isSelected = sameSquare(selected, sq);
              const isLastFrom = sameSquare(lastMove?.from, sq);
              const isLastTo = sameSquare(lastMove?.to, sq);
              const isLastMove = isLastFrom || isLastTo;
              const isPremoveSq =
                sameSquare(premove?.from, sq) || sameSquare(premove?.to, sq);
              const userHl = highlights.find((h) => sameSquare(h.square, sq));
              const targetKind = targetSquares.get(`${r},${c}`);
              const isDraggedHere = dragState && sameSquare(dragState.from, sq);
              const alg = squareToAlgebraic(sq);

              const bg = isLastMove
                ? dark
                  ? themeColors.lastMoveDark
                  : themeColors.lastMoveLight
                : dark
                  ? themeColors.dark
                  : themeColors.light;

              const pieceDesc = piece
                ? piece.chessType
                  ? CHESS_PIECE_NAMES[piece.chessType][piece.color === 'w' ? 0 : 1]
                  : `${piece.color === 'w' ? 'біла' : 'чорна'} ${piece.king ? 'дамка' : 'шашка'}`
                : 'порожня клітинка';

              const isCheckSq = sameSquare(checkSquare, sq);
              const showClassBadge = isLastTo && lastClassification;
              const badgeMeta = showClassBadge
                ? CLASSIFICATION_META[lastClassification]
                : null;

              return (
                <button
                  key={`${r}-${c}`}
                  type="button"
                  data-square={`${r},${c}`}
                  data-alg={alg}
                  aria-label={`${alg} — ${pieceDesc}`}
                  onClick={() => handleLeftClickSquare(sq)}
                  onPointerDown={(e) => handlePointerDown(e, sq)}
                  className="relative flex h-full w-full items-center justify-center border-0 p-0 focus-visible:z-30 focus-visible:outline-2 focus-visible:outline-[#f7c631]"
                  style={{
                    backgroundColor: bg,
                    cursor: piece || targetKind ? 'pointer' : 'default',
                  }}
                >
                  {/* Selected highlight */}
                  {isSelected && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      style={{ backgroundColor: 'rgba(255, 255, 51, 0.42)' }}
                    />
                  )}

                  {/* King in check crimson radial glow */}
                  {isCheckSq && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      data-testid="check-highlight"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(255, 36, 36, 0.92) 0%, rgba(215, 24, 24, 0.65) 55%, rgba(215, 24, 24, 0) 85%)',
                      }}
                    />
                  )}

                  {/* Premove crimson-red highlight ("червона така штучка") */}
                  {isPremoveSq && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      data-testid="premove-highlight"
                      style={{ backgroundColor: 'rgba(235, 97, 80, 0.72)' }}
                    />
                  )}

                  {/* Right-click square highlight */}
                  {userHl && (
                    <div
                      className="pointer-events-none absolute inset-0"
                      data-testid={`square-highlight-${userHl.color}`}
                      style={{ backgroundColor: HIGHLIGHT_BG[userHl.color] }}
                    />
                  )}

                  {/* Edge coordinates inside squares (Chess.com style) */}
                  {visualColIdx === 0 && (
                    <span
                      className="pointer-events-none absolute top-[4%] left-[6%] text-[10px] font-bold leading-none sm:text-[11px]"
                      style={{
                        color: dark ? themeColors.coordOnDark : themeColors.coordOnLight,
                      }}
                    >
                      {BOARD_SIZE - r}
                    </span>
                  )}
                  {visualRowIdx === 7 && (
                    <span
                      className="pointer-events-none absolute right-[6%] bottom-[4%] text-[10px] font-bold leading-none sm:text-[11px]"
                      style={{
                        color: dark ? themeColors.coordOnDark : themeColors.coordOnLight,
                      }}
                    >
                      {FILES[c]}
                    </span>
                  )}

                  {/* Piece disc or chess SVG */}
                  {piece && (
                    <PieceVisual
                      piece={piece}
                      mode={mode}
                      tiltDeg={tiltDeg}
                      selected={isSelected}
                      isCaptureRequired={capturePieceKeys.has(`${r},${c}`)}
                      isDragged={Boolean(isDraggedHere)}
                    />
                  )}

                  {/* Legal move / capture / premove target dot */}
                  {targetKind && (
                    <div
                      className="pointer-events-none absolute inset-0 flex items-center justify-center"
                      aria-hidden="true"
                    >
                      {targetKind === 'capture' || piece ? (
                        <div
                          className="h-[86%] w-[86%] rounded-full"
                          style={{
                            border:
                              targetKind === 'premove'
                                ? '5px solid rgba(235, 97, 80, 0.55)'
                                : '5px solid rgba(0, 0, 0, 0.22)',
                          }}
                        />
                      ) : (
                        <div
                          className="h-[32%] w-[32%] rounded-full"
                          style={{
                            backgroundColor:
                              targetKind === 'premove'
                                ? 'rgba(235, 97, 80, 0.55)'
                                : 'rgba(0, 0, 0, 0.22)',
                          }}
                        />
                      )}
                    </div>
                  )}

                  {/* Chess.com-style move classification badge */}
                  {badgeMeta && (
                    <span
                      className="animate-badge-pop pointer-events-none absolute -top-[1px] -right-[1px] z-20 flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-mono text-[10px] font-extrabold leading-none shadow-md sm:h-6 sm:min-w-[24px] sm:text-xs"
                      style={{
                        backgroundColor: badgeMeta.color,
                        color: badgeMeta.textColor,
                        border: '1.5px solid rgba(255,255,255,0.85)',
                      }}
                      title={badgeMeta.label}
                    >
                      {badgeMeta.symbol}
                    </span>
                  )}
                </button>
              );
            }),
          )}

          {/* Crisp SVG arrows overlay */}
          <AnnotationLayer
            flipped={flipped}
            userArrows={userArrows}
            draftArrow={draftArrow}
            engineArrow={engineBestMove}
            previewArrow={previewMove}
            premove={premove}
          />
        </div>
      </div>

      {/* Floating dragged piece ghost following cursor */}
      {dragState && (
        <div
          className="pointer-events-none fixed z-50 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center sm:h-16 sm:w-16"
          style={{ left: dragState.x, top: dragState.y }}
          aria-hidden="true"
        >
          <PieceVisual
            piece={dragState.piece}
            mode="2d"
            selected={false}
            isCaptureRequired={false}
            isDragged={false}
          />
        </div>
      )}
    </div>
  );
}
