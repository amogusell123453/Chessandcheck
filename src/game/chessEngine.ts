import {
  applyChessMove,
  chessPositionHash,
  getChessCapturesOnly,
  getChessLegalMoves,
  isInCheck,
} from './chessRules';
import { BOARD_SIZE, oppositeColor } from './rules';
import type {
  Board,
  ChessMeta,
  ChessPieceType,
  Color,
  EngineAnalysis,
  EngineLine,
  Move,
} from './types';

const WIN_SCORE = 9900;
const MAX_TT_SIZE = 50000;

const MAT_VAL: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 0,
};

// Piece-Square Tables (from White's perspective, index = r * 8 + c)
const PAWN_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
  50, 50, 50, 50, 50, 50, 50, 50,
  10, 10, 20, 30, 30, 20, 10, 10,
   5,  5, 10, 27, 27, 10,  5,  5,
   0,  0,  0, 24, 24,  0,  0,  0,
   5, -5,-10,  0,  0,-10, -5,  5,
   5, 10, 10,-20,-20, 10, 10,  5,
   0,  0,  0,  0,  0,  0,  0,  0,
];

const KNIGHT_PST = [
 -50,-40,-30,-30,-30,-30,-40,-50,
 -40,-20,  0,  0,  0,  0,-20,-40,
 -30,  0, 10, 15, 15, 10,  0,-30,
 -30,  5, 15, 20, 20, 15,  5,-30,
 -30,  0, 15, 20, 20, 15,  0,-30,
 -30,  5, 10, 15, 15, 10,  5,-30,
 -40,-20,  0,  5,  5,  0,-20,-40,
 -50,-40,-30,-30,-30,-30,-40,-50,
];

const BISHOP_PST = [
 -20,-10,-10,-10,-10,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  8, 10, 10,  8,  0,-10,
 -10,  5,  8, 12, 12,  8,  5,-10,
 -10,  0, 12, 12, 12, 12,  0,-10,
 -10, 10, 10, 10, 10, 10, 10,-10,
 -10,  6,  0,  0,  0,  0,  6,-10,
 -20,-10,-10,-10,-10,-10,-10,-20,
];

const ROOK_PST = [
   0,  0,  0,  0,  0,  0,  0,  0,
   5, 10, 10, 10, 10, 10, 10,  5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
  -5,  0,  0,  0,  0,  0,  0, -5,
   0,  0,  0,  6,  6,  0,  0,  0,
];

const QUEEN_PST = [
 -20,-10,-10, -5, -5,-10,-10,-20,
 -10,  0,  0,  0,  0,  0,  0,-10,
 -10,  0,  5,  5,  5,  5,  0,-10,
  -5,  0,  5,  5,  5,  5,  0, -5,
   0,  0,  5,  5,  5,  5,  0, -5,
 -10,  5,  5,  5,  5,  5,  0,-10,
 -10,  0,  5,  0,  0,  0,  0,-10,
 -20,-10,-10, -5, -5,-10,-10,-20,
];

const KING_MG_PST = [
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -30,-40,-40,-50,-50,-40,-40,-30,
 -20,-30,-30,-40,-40,-30,-30,-20,
 -10,-20,-20,-20,-20,-20,-20,-10,
  20, 20,  0,  0,  0,  0, 20, 20,
  20, 30, 10,  0,  0, 10, 30, 20,
];

const KING_EG_PST = [
 -50,-40,-30,-20,-20,-30,-40,-50,
 -30,-20,-10,  0,  0,-10,-20,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 30, 40, 40, 30,-10,-30,
 -30,-10, 20, 30, 30, 20,-10,-30,
 -30,-30,  0,  0,  0,  0,-30,-30,
 -50,-30,-30,-30,-30,-30,-30,-50,
];

function pstBonus(type: ChessPieceType, r: number, c: number, color: Color, endgame: boolean): number {
  const idx = color === 'w' ? r * 8 + c : (7 - r) * 8 + c;
  switch (type) {
    case 'p': return PAWN_PST[idx];
    case 'n': return KNIGHT_PST[idx];
    case 'b': return BISHOP_PST[idx];
    case 'r': return ROOK_PST[idx];
    case 'q': return QUEEN_PST[idx];
    case 'k': return endgame ? KING_EG_PST[idx] : KING_MG_PST[idx];
  }
}

export function evaluateChessPosition(board: Board, turn: Color): number {
  let nonPawnMaterial = 0;
  let score = 0;
  let wBishops = 0;
  let bBishops = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p?.chessType) continue;
      if (p.chessType !== 'p' && p.chessType !== 'k') {
        nonPawnMaterial += MAT_VAL[p.chessType];
      }
      if (p.chessType === 'b') {
        if (p.color === 'w') wBishops++;
        else bBishops++;
      }
    }
  }

  const endgame = nonPawnMaterial <= 2600;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p?.chessType) continue;
      const val = MAT_VAL[p.chessType] + pstBonus(p.chessType, r, c, p.color, endgame);
      score += p.color === 'w' ? val : -val;
    }
  }

  // Bishop pair bonus
  if (wBishops >= 2) score += 32;
  if (bBishops >= 2) score -= 32;

  // Small tempo bonus
  score += turn === 'w' ? 8 : -8;
  return score;
}

interface TTEntry {
  depth: number;
  score: number;
  flag: 'exact' | 'lower' | 'upper';
  bestKey: string;
}

function moveKey(m: Move): string {
  return `${m.from.r}${m.from.c}${m.to.r}${m.to.c}${m.promotion ?? ''}`;
}

function orderMoves(board: Board, moves: Move[], preferredKey: string): Move[] {
  return [...moves].sort((a, b) => {
    const scoreMove = (m: Move) => {
      if (preferredKey && moveKey(m) === preferredKey) return 10000;
      let s = 0;
      if (m.captures.length > 0) {
        const victim = board[m.captures[0].r][m.captures[0].c]?.chessType ?? 'p';
        const attacker = board[m.from.r][m.from.c]?.chessType ?? 'p';
        s += 500 + MAT_VAL[victim] * 10 - MAT_VAL[attacker];
      }
      if (m.promotion) s += 450 + MAT_VAL[m.promotion];
      if (m.isCastle) s += 80;
      return s;
    };
    return scoreMove(b) - scoreMove(a);
  });
}

export function analyzeChessPosition(
  board: Board,
  turn: Color,
  meta: ChessMeta,
  options: { maxDepth?: number; timeLimitMs?: number; multiPv?: number } = {},
): EngineAnalysis {
  const maxDepth = Math.max(1, Math.min(options.maxDepth ?? 3, 5));
  const timeLimitMs = options.timeLimitMs ?? 420;
  const multiPvCount = Math.max(1, Math.min(options.multiPv ?? 3, 4));

  const startTime = Date.now();
  const deadline = startTime + timeLimitMs;
  const tt = new Map<string, TTEntry>();
  let nodes = 0;
  let aborted = false;

  const rootMoves = getChessLegalMoves(board, turn, meta, true);
  if (rootMoves.length === 0) {
    const inCheck = isInCheck(board, turn);
    const terminalScore = inCheck ? (turn === 'w' ? -WIN_SCORE : WIN_SCORE) : 0;
    return {
      score: terminalScore,
      mateIn: inCheck ? 0 : undefined,
      depth: 0,
      nodes: 1,
      bestMove: null,
      pv: [],
      lines: [],
      timeMs: 0,
    };
  }

  function extractPv(
    startBoard: Board,
    startTurn: Color,
    startMeta: ChessMeta,
    firstMove: Move,
    maxLen: number,
  ): Move[] {
    const pv: Move[] = [firstMove];
    let cur = applyChessMove(startBoard, startMeta, firstMove);
    let curTurn = oppositeColor(startTurn);
    const seen = new Set<string>([chessPositionHash(startBoard, startTurn, startMeta)]);

    for (let i = 1; i < maxLen; i++) {
      const h = chessPositionHash(cur.board, curTurn, cur.meta);
      if (seen.has(h)) break;
      seen.add(h);
      const cached = tt.get(h);
      if (!cached?.bestKey) break;
      const legals = getChessLegalMoves(cur.board, curTurn, cur.meta, true);
      const found = legals.find((m) => moveKey(m) === cached.bestKey);
      if (!found) break;
      pv.push(found);
      cur = applyChessMove(cur.board, cur.meta, found);
      curTurn = oppositeColor(curTurn);
    }

    return pv;
  }

  function quiesce(
    b: Board,
    t: Color,
    m: ChessMeta,
    alpha: number,
    beta: number,
    qDepth: number,
  ): number {
    nodes++;
    if ((nodes & 255) === 0 && Date.now() >= deadline) {
      aborted = true;
      return 0;
    }

    const sign = t === 'w' ? 1 : -1;
    const standPat = sign * evaluateChessPosition(b, t);
    if (qDepth >= 3) return standPat;
    if (standPat >= beta) return beta;
    if (standPat > alpha) alpha = standPat;

    const captures = orderMoves(b, getChessCapturesOnly(b, t, m), '');
    for (const move of captures) {
      const child = applyChessMove(b, m, move);
      const val = -quiesce(child.board, oppositeColor(t), child.meta, -beta, -alpha, qDepth + 1);
      if (aborted) return 0;
      if (val >= beta) return beta;
      if (val > alpha) alpha = val;
    }
    return alpha;
  }

  function negamax(
    b: Board,
    t: Color,
    m: ChessMeta,
    depth: number,
    alpha: number,
    beta: number,
    ply: number,
  ): number {
    nodes++;
    if ((nodes & 255) === 0 && Date.now() >= deadline) {
      aborted = true;
      return 0;
    }

    const hash = chessPositionHash(b, t, m);
    const origAlpha = alpha;
    const cached = tt.get(hash);
    if (cached && cached.depth >= depth) {
      if (cached.flag === 'exact') return cached.score;
      if (cached.flag === 'lower' && cached.score > alpha) alpha = cached.score;
      else if (cached.flag === 'upper' && cached.score < beta) beta = cached.score;
      if (alpha >= beta) return cached.score;
    }

    const moves = getChessLegalMoves(b, t, m, false);
    if (moves.length === 0) {
      if (isInCheck(b, t)) return -WIN_SCORE + ply;
      return 0; // Stalemate
    }

    if (depth <= 0) {
      return quiesce(b, t, m, alpha, beta, 0);
    }

    const ordered = orderMoves(b, moves, cached?.bestKey ?? '');
    let bestVal = -WIN_SCORE - 1000;
    let bestKey = moveKey(ordered[0]);

    for (const move of ordered) {
      const child = applyChessMove(b, m, move);
      const val = -negamax(
        child.board,
        oppositeColor(t),
        child.meta,
        depth - 1,
        -beta,
        -alpha,
        ply + 1,
      );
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
      tt.set(hash, { depth, score: bestVal, flag, bestKey });
    }

    return bestVal;
  }

  let completedDepth = 0;
  let lastLines: EngineLine[] = [];
  const sign = turn === 'w' ? 1 : -1;

  for (let d = 1; d <= maxDepth; d++) {
    const scored: Array<{ move: Move; scoreFromWhite: number }> = [];
    const orderedRoot =
      lastLines.length > 0
        ? orderMoves(board, rootMoves, moveKey(lastLines[0].pv[0]))
        : orderMoves(board, rootMoves, '');

    for (const move of orderedRoot) {
      const child = applyChessMove(board, meta, move);
      const val = -negamax(
        child.board,
        oppositeColor(turn),
        child.meta,
        d - 1,
        -WIN_SCORE - 500,
        WIN_SCORE + 500,
        1,
      );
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

    lastLines = scored.slice(0, multiPvCount).map((item) => {
      const absScore = Math.abs(item.scoreFromWhite);
      const isMate = absScore >= WIN_SCORE - 200;
      const matePlies = isMate ? Math.max(1, WIN_SCORE - absScore) : undefined;
      const mateIn = matePlies !== undefined ? Math.max(1, Math.ceil(matePlies / 2)) : undefined;
      return {
        score: item.scoreFromWhite,
        mateIn,
        depth: d,
        pv: extractPv(board, turn, meta, item.move, Math.min(d + 1, 5)),
      };
    });

    completedDepth = d;
    if (d >= 2 && Date.now() >= deadline) break;
    if (rootMoves.length === 1 && d >= 2) break;
  }

  const bestLine = lastLines[0];
  return {
    score: bestLine?.score ?? evaluateChessPosition(board, turn),
    mateIn: bestLine?.mateIn,
    depth: completedDepth,
    nodes,
    bestMove: bestLine?.pv[0] ?? rootMoves[0] ?? null,
    pv: bestLine?.pv ?? [],
    lines: lastLines,
    timeMs: Date.now() - startTime,
  };
}

export function pickChessAiMove(
  board: Board,
  turn: Color,
  meta: ChessMeta,
  depth: number,
  timeMs: number,
  noiseCp: number,
): { move: Move | null; analysis: EngineAnalysis } {
  const analysis = analyzeChessPosition(board, turn, meta, {
    maxDepth: Math.min(4, Math.max(1, Math.ceil(depth / 2))),
    timeLimitMs: Math.min(900, timeMs),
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

  const pickIdx = Math.floor(Math.random() * Math.min(acceptable.length, 3));
  return { move: acceptable[pickIdx].pv[0], analysis };
}
