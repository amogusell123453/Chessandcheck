import {
  BOARD_SIZE,
  applyMoveToBoard,
  getLegalCapturesOnly,
  getLegalMoves,
  movesEqual,
  oppositeColor,
  positionHash,
} from './rules';
import type {
  AccuracySummary,
  Board,
  Color,
  EngineAnalysis,
  EngineLine,
  HistoryEntry,
  Move,
  MoveClassification,
  RulesVariant,
} from './types';

const WIN_SCORE = 9900;
const MAX_TT_SIZE = 60000;

interface TTEntry {
  depth: number;
  score: number;
  flag: 'exact' | 'lower' | 'upper';
  bestMoveKey: string;
}

function moveKey(m: Move): string {
  return `${m.from.r}${m.from.c}-${m.to.r}${m.to.c}-${m.captures.length}`;
}

/**
 * Evaluates a position statically from White's perspective in centipawns.
 * Fast, pure, zero-allocation hot path tuned for 8x8 checkers.
 */
export function evaluatePosition(
  board: Board,
  turn: Color,
  rules: RulesVariant,
): number {
  let wScore = 0;
  let bScore = 0;
  let wPieces = 0;
  let bPieces = 0;
  let wBackRow = 0;
  let bBackRow = 0;

  const kingValue = rules === 'ukrainian' ? 350 : 280;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = (r + 1) % 2; c < BOARD_SIZE; c += 2) {
      const p = board[r][c];
      if (!p) continue;

      const isCenter = r >= 2 && r <= 5 && c >= 2 && c <= 5;
      const isEdge = c === 0 || c === BOARD_SIZE - 1;

      if (p.color === 'w') {
        wPieces++;
        if (p.king) {
          let val = kingValue;
          if (isCenter) val += 18;
          if (r === c - 1 || r === c + 1) val += 10; // Main diagonal proximity
          wScore += val;
        } else {
          const advancement = 7 - r;
          let val = 100 + advancement * 8;
          if (advancement === 6) val += 26; // Near promotion
          if (isCenter) val += 12;
          else if (isEdge) val -= 5;
          if (r === 7) {
            wBackRow++;
            val += 14;
          }
          // Protect adjacent diagonal flanks
          if (r < 7 && c > 0 && board[r + 1][c - 1]?.color === 'w') val += 6;
          if (r < 7 && c < 7 && board[r + 1][c + 1]?.color === 'w') val += 6;
          wScore += val;
        }
      } else {
        bPieces++;
        if (p.king) {
          let val = kingValue;
          if (isCenter) val += 18;
          if (r === c - 1 || r === c + 1) val += 10;
          bScore += val;
        } else {
          const advancement = r;
          let val = 100 + advancement * 8;
          if (advancement === 6) val += 26;
          if (isCenter) val += 12;
          else if (isEdge) val -= 5;
          if (r === 0) {
            bBackRow++;
            val += 14;
          }
          if (r > 0 && c > 0 && board[r - 1][c - 1]?.color === 'b') val += 6;
          if (r > 0 && c < 7 && board[r - 1][c + 1]?.color === 'b') val += 6;
          bScore += val;
        }
      }
    }
  }

  if (wPieces === 0) return -WIN_SCORE;
  if (bPieces === 0) return WIN_SCORE;

  // Endgame simplification nudge: encourage trading when ahead
  const pieceDiff = wPieces - bPieces;
  let score = wScore - bScore;
  if (wPieces + bPieces <= 10 && pieceDiff !== 0) {
    score += pieceDiff * 14;
  }

  // Slight back-row retention bonus during opening/middlegame
  if (wPieces + bPieces >= 12) {
    score += (wBackRow - bBackRow) * 4;
  }

  // Small tempo bonus
  score += turn === 'w' ? 8 : -8;

  return score;
}

function orderMoves(moves: Move[], preferredKey: string): Move[] {
  return [...moves].sort((a, b) => {
    const aPref = preferredKey && moveKey(a) === preferredKey ? 1000 : 0;
    const bPref = preferredKey && moveKey(b) === preferredKey ? 1000 : 0;
    const aScore = aPref + a.captures.length * 100 + (a.promoted ? 80 : 0) + (a.to.c >= 2 && a.to.c <= 5 ? 8 : 0);
    const bScore = bPref + b.captures.length * 100 + (b.promoted ? 80 : 0) + (b.to.c >= 2 && b.to.c <= 5 ? 8 : 0);
    return bScore - aScore;
  });
}

export interface SearchOptions {
  maxDepth?: number;
  timeLimitMs?: number;
  multiPv?: number;
}

export function analyzePosition(
  board: Board,
  turn: Color,
  rules: RulesVariant,
  options: SearchOptions = {},
): EngineAnalysis {
  const maxDepth = Math.max(1, Math.min(options.maxDepth ?? 6, 10));
  const timeLimitMs = options.timeLimitMs ?? 450;
  const multiPvCount = Math.max(1, Math.min(options.multiPv ?? 3, 5));

  const startTime = Date.now();
  const deadline = startTime + timeLimitMs;
  const tt = new Map<string, TTEntry>();
  let nodes = 0;
  let aborted = false;

  const rootMoves = getLegalMoves(board, turn, rules);
  if (rootMoves.length === 0) {
    const loseScore = turn === 'w' ? -WIN_SCORE : WIN_SCORE;
    return {
      score: loseScore,
      mateIn: 0,
      depth: 0,
      nodes: 1,
      bestMove: null,
      pv: [],
      lines: [],
      timeMs: 0,
    };
  }

  function extractPv(startBoard: Board, startTurn: Color, firstMove: Move, maxLen: number): Move[] {
    const pv: Move[] = [firstMove];
    let curBoard = applyMoveToBoard(startBoard, firstMove);
    let curTurn = oppositeColor(startTurn);
    const seen = new Set<string>([positionHash(startBoard, startTurn)]);

    for (let i = 1; i < maxLen; i++) {
      const h = positionHash(curBoard, curTurn);
      if (seen.has(h)) break;
      seen.add(h);
      const entry = tt.get(h);
      if (!entry?.bestMoveKey) break;
      const legals = getLegalMoves(curBoard, curTurn, rules);
      const found = legals.find((m) => moveKey(m) === entry.bestMoveKey);
      if (!found) break;
      pv.push(found);
      curBoard = applyMoveToBoard(curBoard, found);
      curTurn = oppositeColor(curTurn);
    }

    return pv;
  }

  function quiesce(
    b: Board,
    t: Color,
    alpha: number,
    beta: number,
    qDepth: number,
  ): number {
    nodes++;
    if ((nodes & 1023) === 0 && Date.now() >= deadline) {
      aborted = true;
      return 0;
    }

    const captures = getLegalCapturesOnly(b, t, rules);
    const sign = t === 'w' ? 1 : -1;

    if (captures.length === 0 || qDepth >= 6) {
      return sign * evaluatePosition(b, t, rules);
    }

    // Mandatory captures: must search captures without standing pat
    let best = -WIN_SCORE - 1000;
    const ordered = orderMoves(captures, '');
    for (const move of ordered) {
      const child = applyMoveToBoard(b, move);
      const val = -quiesce(child, oppositeColor(t), -beta, -alpha, qDepth + 1);
      if (aborted) return 0;
      if (val > best) best = val;
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }
    return best;
  }

  function negamax(
    b: Board,
    t: Color,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number {
    nodes++;
    if ((nodes & 1023) === 0 && Date.now() >= deadline) {
      aborted = true;
      return 0;
    }

    const hash = positionHash(b, t);
    const origAlpha = alpha;
    const cached = tt.get(hash);
    if (cached && cached.depth >= depth) {
      if (cached.flag === 'exact') return cached.score;
      if (cached.flag === 'lower' && cached.score > alpha) alpha = cached.score;
      else if (cached.flag === 'upper' && cached.score < beta) beta = cached.score;
      if (alpha >= beta) return cached.score;
    }

    const moves = getLegalMoves(b, t, rules);
    if (moves.length === 0) {
      return -WIN_SCORE + ply;
    }

    if (depth <= 0) {
      return quiesce(b, t, alpha, beta, 0);
    }

    const ordered = orderMoves(moves, cached?.bestMoveKey ?? '');
    let bestVal = -WIN_SCORE - 1000;
    let bestKey = moveKey(ordered[0]);

    for (const move of ordered) {
      const child = applyMoveToBoard(b, move);
      const val = -negamax(child, oppositeColor(t), depth - 1, -beta, -alpha, ply + 1);
      if (aborted) return 0;

      if (val > bestVal) {
        bestVal = val;
        bestKey = moveKey(move);
      }
      if (val > alpha) alpha = val;
      if (alpha >= beta) break;
    }

    if (tt.size < MAX_TT_SIZE) {
      let flag: TTEntry['flag'] = 'exact';
      if (bestVal <= origAlpha) flag = 'upper';
      else if (bestVal >= beta) flag = 'lower';
      tt.set(hash, { depth, score: bestVal, flag, bestMoveKey: bestKey });
    }

    return bestVal;
  }

  let completedDepth = 0;
  let lastLines: EngineLine[] = [];
  const sign = turn === 'w' ? 1 : -1;

  // Iterative deepening
  for (let d = 1; d <= maxDepth; d++) {
    const scored: Array<{ move: Move; scoreFromWhite: number }> = [];
    const orderedRoot =
      lastLines.length > 0
        ? orderMoves(rootMoves, moveKey(lastLines[0].pv[0]))
        : orderMoves(rootMoves, '');

    for (const move of orderedRoot) {
      const child = applyMoveToBoard(board, move);
      // Full window at root so multi-PV scores are accurate
      const val = -negamax(child, oppositeColor(turn), d - 1, -WIN_SCORE - 500, WIN_SCORE + 500, 1);
      if (aborted) break;
      scored.push({ move, scoreFromWhite: sign * val });
    }

    if (aborted && d > 1) break;
    if (scored.length === 0) break;

    scored.sort((a, b) =>
      turn === 'w'
        ? b.scoreFromWhite - a.scoreFromWhite
        : a.scoreFromWhite - b.scoreFromWhite,
    );

    const lines: EngineLine[] = scored.slice(0, multiPvCount).map((item) => {
      const absScore = Math.abs(item.scoreFromWhite);
      const isMate = absScore >= WIN_SCORE - 200;
      const mateIn = isMate ? Math.max(1, Math.round((WIN_SCORE - absScore) / 1)) : undefined;
      return {
        score: item.scoreFromWhite,
        mateIn,
        depth: d,
        pv: extractPv(board, turn, item.move, Math.min(d + 1, 6)),
      };
    });

    lastLines = lines;
    completedDepth = d;

    if (d >= 2 && Date.now() >= deadline) break;
    // Stop early only when only 1 legal move exists and we've already evaluated it decently
    if (rootMoves.length === 1 && d >= 3) break;
  }

  const bestLine = lastLines[0];
  return {
    score: bestLine?.score ?? evaluatePosition(board, turn, rules),
    mateIn: bestLine?.mateIn,
    depth: completedDepth,
    nodes,
    bestMove: bestLine?.pv[0] ?? rootMoves[0] ?? null,
    pv: bestLine?.pv ?? [],
    lines: lastLines,
    timeMs: Date.now() - startTime,
  };
}

/**
 * Picks a move for the AI opponent based on difficulty level, injecting controlled
 * inaccuracy noise on lower tiers so beginners can genuinely win.
 */
export function pickAiMove(
  board: Board,
  turn: Color,
  rules: RulesVariant,
  depth: number,
  timeMs: number,
  noiseCp: number,
): { move: Move | null; analysis: EngineAnalysis } {
  const analysis = analyzePosition(board, turn, rules, {
    maxDepth: depth,
    timeLimitMs: timeMs,
    multiPv: noiseCp > 0 ? 4 : 3,
  });

  if (analysis.lines.length <= 1 || noiseCp <= 0) {
    return { move: analysis.bestMove, analysis };
  }

  const bestScore = analysis.lines[0].score;
  const acceptable = analysis.lines.filter((line) => {
    const loss = turn === 'w' ? bestScore - line.score : line.score - bestScore;
    return loss <= noiseCp * 1.4;
  });

  if (acceptable.length <= 1) {
    return { move: analysis.bestMove, analysis };
  }

  // Weighted random pick favoring better moves
  const pickIdx = Math.floor(Math.random() * Math.min(acceptable.length, 3));
  return { move: acceptable[pickIdx].pv[0], analysis };
}

/**
 * Converts centipawn score to White winning probability (0..100),
 * using Chess.com's logistic curve scaled nicely for checkers.
 */
export function scoreToWinPct(scoreCp: number): number {
  const clamped = Math.max(-2500, Math.min(2500, scoreCp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.0038 * clamped)) - 1);
}

/**
 * Classifies a move like Chess.com based on win% loss compared to the engine's best move.
 */
export function classifyMove(
  color: Color,
  scoreBeforeWhite: number,
  scoreAfterWhite: number,
  playedMove: Move,
  bestMove: Move | null,
  secondBestScoreWhite?: number,
): { classification: MoveClassification; evalDropWinPct: number } {
  const beforePct = color === 'w' ? scoreToWinPct(scoreBeforeWhite) : 100 - scoreToWinPct(scoreBeforeWhite);
  const afterPct = color === 'w' ? scoreToWinPct(scoreAfterWhite) : 100 - scoreToWinPct(scoreAfterWhite);
  const drop = Math.max(0, beforePct - afterPct);

  const isBest = movesEqual(playedMove, bestMove);

  // Detect forced "great" move (only move keeping advantage/drawing)
  if (isBest && secondBestScoreWhite !== undefined) {
    const secondPct =
      color === 'w'
        ? scoreToWinPct(secondBestScoreWhite)
        : 100 - scoreToWinPct(secondBestScoreWhite);
    const gap = beforePct - secondPct;
    if (playedMove.captures.length >= 2 && gap >= 12) {
      return { classification: 'brilliant', evalDropWinPct: drop };
    }
    if (gap >= 14) {
      return { classification: 'great', evalDropWinPct: drop };
    }
  }

  if (isBest || drop <= 1.2) {
    return { classification: 'best', evalDropWinPct: drop };
  }
  if (drop <= 5.0) {
    return { classification: 'good', evalDropWinPct: drop };
  }
  if (drop <= 11.5) {
    return { classification: 'inaccuracy', evalDropWinPct: drop };
  }
  if (drop <= 22.0) {
    return { classification: 'mistake', evalDropWinPct: drop };
  }
  return { classification: 'blunder', evalDropWinPct: drop };
}

/**
 * Computes Chess.com-style Accuracy % for both sides from evaluated move history.
 */
export function calculateAccuracy(history: HistoryEntry[]): AccuracySummary {
  const emptyCounts = (): Record<MoveClassification, number> => ({
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  });

  const counts = { w: emptyCounts(), b: emptyCounts() };
  const moveAccuracies: { w: number[]; b: number[] } = { w: [], b: [] };

  for (const entry of history) {
    if (entry.classification) {
      counts[entry.color][entry.classification]++;
    }
    if (typeof entry.evalDropWinPct === 'number') {
      const acc = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * entry.evalDropWinPct) - 3.1669));
      moveAccuracies[entry.color].push(acc);
    }
  }

  const avg = (arr: number[]): number | null => {
    if (arr.length === 0) return null;
    const sum = arr.reduce((a, b) => a + b, 0);
    return Math.round((sum / arr.length) * 10) / 10;
  };

  return {
    white: avg(moveAccuracies.w),
    black: avg(moveAccuracies.b),
    counts,
  };
}

export function formatEvalScore(score: number, mateIn?: number): string {
  if (typeof mateIn === 'number' && mateIn > 0) {
    return score >= 0 ? `M${mateIn}` : `-M${mateIn}`;
  }
  if (Math.abs(score) >= WIN_SCORE - 200) {
    return score >= 0 ? '+M' : '-M';
  }
  const pawns = score / 100;
  const formatted = Math.abs(pawns).toFixed(1);
  if (Math.abs(pawns) < 0.05) return '0.0';
  return pawns > 0 ? `+${formatted}` : `-${formatted}`;
}
