import {
  BOARD_SIZE,
  cloneBoard,
  inBounds,
  oppositeColor,
  sameSquare,
  squareToAlgebraic,
} from './rules';
import type {
  Board,
  ChessMeta,
  ChessPieceType,
  Color,
  EndReason,
  GameStatus,
  Move,
  Piece,
  Square,
} from './types';

const BACK_RANK: ChessPieceType[] = ['r', 'n', 'b', 'q', 'k', 'b', 'n', 'r'];
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const PROMO_PIECES: ChessPieceType[] = ['q', 'r', 'b', 'n'];

const KNIGHT_OFFSETS: ReadonlyArray<[number, number]> = [
  [-2, -1], [-2, 1], [-1, -2], [-1, 2],
  [1, -2], [1, 2], [2, -1], [2, 1],
];

const BISHOP_DIRS: ReadonlyArray<[number, number]> = [
  [-1, -1], [-1, 1], [1, -1], [1, 1],
];

const ROOK_DIRS: ReadonlyArray<[number, number]> = [
  [-1, 0], [1, 0], [0, -1], [0, 1],
];

const ALL_DIRS: ReadonlyArray<[number, number]> = [...BISHOP_DIRS, ...ROOK_DIRS];

export function createInitialChessMeta(): ChessMeta {
  return {
    castling: { wk: true, wq: true, bk: true, bq: true },
    enPassant: null,
  };
}

export function cloneChessMeta(meta: ChessMeta): ChessMeta {
  return {
    castling: { ...meta.castling },
    enPassant: meta.enPassant ? { ...meta.enPassant } : null,
  };
}

export function createInitialChessBoard(): Board {
  const board: Board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );

  for (let c = 0; c < BOARD_SIZE; c++) {
    board[0][c] = { color: 'b', king: BACK_RANK[c] === 'k', chessType: BACK_RANK[c] };
    board[1][c] = { color: 'b', king: false, chessType: 'p' };
    board[6][c] = { color: 'w', king: false, chessType: 'p' };
    board[7][c] = { color: 'w', king: BACK_RANK[c] === 'k', chessType: BACK_RANK[c] };
  }
  return board;
}

export function chessPositionHash(board: Board, turn: Color, meta: ChessMeta): string {
  let out = turn;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p || !p.chessType) out += '.';
      else out += p.color === 'w' ? p.chessType.toUpperCase() : p.chessType;
    }
  }
  out += meta.castling.wk ? 'K' : '';
  out += meta.castling.wq ? 'Q' : '';
  out += meta.castling.bk ? 'k' : '';
  out += meta.castling.bq ? 'q' : '';
  out += meta.enPassant ? squareToAlgebraic(meta.enPassant) : '-';
  return out;
}

export function findKing(board: Board, color: Color): Square | null {
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (p && p.color === color && p.chessType === 'k') return { r, c };
    }
  }
  return null;
}

export function isSquareAttacked(
  board: Board,
  targetR: number,
  targetC: number,
  byColor: Color,
): boolean {
  // Pawn attacks
  const pawnDir = byColor === 'w' ? 1 : -1; // Pawn standing at targetR + pawnDir attacks targetR
  for (const dc of [-1, 1]) {
    const pr = targetR + pawnDir;
    const pc = targetC + dc;
    if (inBounds(pr, pc)) {
      const p = board[pr][pc];
      if (p && p.color === byColor && p.chessType === 'p') return true;
    }
  }

  // Knight attacks
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const nr = targetR + dr;
    const nc = targetC + dc;
    if (inBounds(nr, nc)) {
      const p = board[nr][nc];
      if (p && p.color === byColor && p.chessType === 'n') return true;
    }
  }

  // King attacks
  for (const [dr, dc] of ALL_DIRS) {
    const kr = targetR + dr;
    const kc = targetC + dc;
    if (inBounds(kr, kc)) {
      const p = board[kr][kc];
      if (p && p.color === byColor && p.chessType === 'k') return true;
    }
  }

  // Bishop / Queen diagonal rays
  for (const [dr, dc] of BISHOP_DIRS) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.chessType === 'b' || p.chessType === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // Rook / Queen orthogonal rays
  for (const [dr, dc] of ROOK_DIRS) {
    let r = targetR + dr;
    let c = targetC + dc;
    while (inBounds(r, c)) {
      const p = board[r][c];
      if (p) {
        if (p.color === byColor && (p.chessType === 'r' || p.chessType === 'q')) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isInCheck(board: Board, color: Color): boolean {
  const king = findKing(board, color);
  if (!king) return false;
  return isSquareAttacked(board, king.r, king.c, oppositeColor(color));
}

function makeChessMove(
  from: Square,
  to: Square,
  piece: Piece,
  captures: Square[],
  extra?: Partial<Pick<Move, 'promotion' | 'isCastle' | 'isEnPassant'>>,
): Move {
  const promo = extra?.promotion;
  return {
    from,
    to,
    path: [from, to],
    captures,
    promoted: Boolean(promo),
    promotion: promo,
    isCastle: extra?.isCastle,
    isEnPassant: extra?.isEnPassant,
    notation: rawChessNotation(piece, from, to, captures.length > 0, promo, extra?.isCastle),
  };
}

function rawChessNotation(
  piece: Piece,
  from: Square,
  to: Square,
  isCapture: boolean,
  promotion?: ChessPieceType,
  isCastle?: 'k' | 'q',
): string {
  if (isCastle === 'k') return 'O-O';
  if (isCastle === 'q') return 'O-O-O';
  const type = piece.chessType ?? 'p';
  const dest = squareToAlgebraic(to);
  if (type === 'p') {
    const base = isCapture ? `${FILES[from.c]}×${dest}` : dest;
    return promotion ? `${base}=${promotion.toUpperCase()}` : base;
  }
  const letter = type.toUpperCase();
  return isCapture ? `${letter}×${dest}` : `${letter}${dest}`;
}

export function applyChessMove(
  board: Board,
  meta: ChessMeta,
  move: Move,
): { board: Board; meta: ChessMeta } {
  const next = cloneBoard(board);
  const nextMeta = cloneChessMeta(meta);
  const moving = next[move.from.r][move.from.c];
  if (!moving || !moving.chessType) return { board: next, meta: nextMeta };

  // Clear en passant default
  nextMeta.enPassant = null;

  // Clear source & captured squares
  next[move.from.r][move.from.c] = null;
  for (const cap of move.captures) {
    next[cap.r][cap.c] = null;
  }

  // Place moving piece (or promoted piece)
  const finalType: ChessPieceType = move.promotion ?? moving.chessType;
  next[move.to.r][move.to.c] = {
    color: moving.color,
    king: finalType === 'k',
    chessType: finalType,
  };

  // Handle rook slide on castling
  if (move.isCastle === 'k') {
    const row = move.from.r;
    const rook = next[row][7];
    next[row][7] = null;
    next[row][5] = rook;
  } else if (move.isCastle === 'q') {
    const row = move.from.r;
    const rook = next[row][0];
    next[row][0] = null;
    next[row][3] = rook;
  }

  // Update en passant target square on double pawn push
  if (moving.chessType === 'p' && Math.abs(move.to.r - move.from.r) === 2) {
    nextMeta.enPassant = { r: (move.from.r + move.to.r) / 2, c: move.from.c };
  }

  // Update castling rights when king/rook moves or rook is captured
  if (moving.chessType === 'k') {
    if (moving.color === 'w') {
      nextMeta.castling.wk = false;
      nextMeta.castling.wq = false;
    } else {
      nextMeta.castling.bk = false;
      nextMeta.castling.bq = false;
    }
  }
  const clearCorner = (r: number, c: number) => {
    if (r === 7 && c === 7) nextMeta.castling.wk = false;
    if (r === 7 && c === 0) nextMeta.castling.wq = false;
    if (r === 0 && c === 7) nextMeta.castling.bk = false;
    if (r === 0 && c === 0) nextMeta.castling.bq = false;
  };
  clearCorner(move.from.r, move.from.c);
  clearCorner(move.to.r, move.to.c);

  return { board: next, meta: nextMeta };
}

function getPseudoMovesForPiece(
  board: Board,
  meta: ChessMeta,
  r: number,
  c: number,
  piece: Piece,
  includeCastles: boolean,
): Move[] {
  const moves: Move[] = [];
  const type = piece.chessType;
  if (!type) return moves;
  const from: Square = { r, c };
  const enemy = oppositeColor(piece.color);

  if (type === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    const promoRow = piece.color === 'w' ? 0 : 7;

    const pushR = r + dir;
    if (inBounds(pushR, c) && board[pushR][c] === null) {
      if (pushR === promoRow) {
        for (const p of PROMO_PIECES) {
          moves.push(makeChessMove(from, { r: pushR, c }, piece, [], { promotion: p }));
        }
      } else {
        moves.push(makeChessMove(from, { r: pushR, c }, piece, []));
        const push2R = r + dir * 2;
        if (r === startRow && inBounds(push2R, c) && board[push2R][c] === null) {
          moves.push(makeChessMove(from, { r: push2R, c }, piece, []));
        }
      }
    }

    // Diagonal captures & en passant
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (target && target.color === enemy) {
        if (nr === promoRow) {
          for (const p of PROMO_PIECES) {
            moves.push(
              makeChessMove(from, { r: nr, c: nc }, piece, [{ r: nr, c: nc }], {
                promotion: p,
              }),
            );
          }
        } else {
          moves.push(makeChessMove(from, { r: nr, c: nc }, piece, [{ r: nr, c: nc }]));
        }
      } else if (meta.enPassant && meta.enPassant.r === nr && meta.enPassant.c === nc) {
        moves.push(
          makeChessMove(from, { r: nr, c: nc }, piece, [{ r, c: nc }], {
            isEnPassant: true,
          }),
        );
      }
    }
    return moves;
  }

  if (type === 'n') {
    for (const [dr, dc] of KNIGHT_OFFSETS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target) {
        moves.push(makeChessMove(from, { r: nr, c: nc }, piece, []));
      } else if (target.color === enemy) {
        moves.push(makeChessMove(from, { r: nr, c: nc }, piece, [{ r: nr, c: nc }]));
      }
    }
    return moves;
  }

  if (type === 'b' || type === 'r' || type === 'q') {
    const dirs = type === 'b' ? BISHOP_DIRS : type === 'r' ? ROOK_DIRS : ALL_DIRS;
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc)) {
        const target = board[nr][nc];
        if (!target) {
          moves.push(makeChessMove(from, { r: nr, c: nc }, piece, []));
        } else {
          if (target.color === enemy) {
            moves.push(makeChessMove(from, { r: nr, c: nc }, piece, [{ r: nr, c: nc }]));
          }
          break;
        }
        nr += dr;
        nc += dc;
      }
    }
    return moves;
  }

  if (type === 'k') {
    for (const [dr, dc] of ALL_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (!inBounds(nr, nc)) continue;
      const target = board[nr][nc];
      if (!target) {
        moves.push(makeChessMove(from, { r: nr, c: nc }, piece, []));
      } else if (target.color === enemy) {
        moves.push(makeChessMove(from, { r: nr, c: nc }, piece, [{ r: nr, c: nc }]));
      }
    }

    if (includeCastles) {
      const homeRow = piece.color === 'w' ? 7 : 0;
      const canK = piece.color === 'w' ? meta.castling.wk : meta.castling.bk;
      const canQ = piece.color === 'w' ? meta.castling.wq : meta.castling.bq;

      if (r === homeRow && c === 4 && !isSquareAttacked(board, homeRow, 4, enemy)) {
        if (
          canK &&
          board[homeRow][5] === null &&
          board[homeRow][6] === null &&
          board[homeRow][7]?.chessType === 'r' &&
          board[homeRow][7]?.color === piece.color &&
          !isSquareAttacked(board, homeRow, 5, enemy) &&
          !isSquareAttacked(board, homeRow, 6, enemy)
        ) {
          moves.push(
            makeChessMove(from, { r: homeRow, c: 6 }, piece, [], { isCastle: 'k' }),
          );
        }
        if (
          canQ &&
          board[homeRow][3] === null &&
          board[homeRow][2] === null &&
          board[homeRow][1] === null &&
          board[homeRow][0]?.chessType === 'r' &&
          board[homeRow][0]?.color === piece.color &&
          !isSquareAttacked(board, homeRow, 3, enemy) &&
          !isSquareAttacked(board, homeRow, 2, enemy)
        ) {
          moves.push(
            makeChessMove(from, { r: homeRow, c: 2 }, piece, [], { isCastle: 'q' }),
          );
        }
      }
    }
  }

  return moves;
}

export function getChessLegalMoves(
  board: Board,
  turn: Color,
  meta: ChessMeta,
  withCheckFlags = true,
): Move[] {
  const legal: Move[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn || !piece.chessType) continue;
      const pseudo = getPseudoMovesForPiece(board, meta, r, c, piece, true);
      for (const m of pseudo) {
        const applied = applyChessMove(board, meta, m);
        if (!isInCheck(applied.board, turn)) {
          legal.push(m);
        }
      }
    }
  }

  if (withCheckFlags) {
    const enemy = oppositeColor(turn);
    for (const m of legal) {
      const applied = applyChessMove(board, meta, m);
      if (isInCheck(applied.board, enemy)) {
        m.isCheck = true;
        const replies = getChessLegalMoves(applied.board, enemy, applied.meta, false);
        if (replies.length === 0) {
          m.isCheckmate = true;
          m.notation = `${m.notation}#`;
        } else {
          m.notation = `${m.notation}+`;
        }
      }
    }
  }

  return legal;
}

export function getChessCapturesOnly(
  board: Board,
  turn: Color,
  meta: ChessMeta,
): Move[] {
  const legal: Move[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn || !piece.chessType) continue;
      const pseudo = getPseudoMovesForPiece(board, meta, r, c, piece, false);
      for (const m of pseudo) {
        if (m.captures.length === 0 && !m.promotion) continue;
        const applied = applyChessMove(board, meta, m);
        if (!isInCheck(applied.board, turn)) {
          legal.push(m);
        }
      }
    }
  }
  return legal;
}

const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

export function countChessMaterial(board: Board): {
  wCaptured: number;
  bCaptured: number;
  materialDiff: number;
} {
  let wMat = 0;
  let bMat = 0;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p?.chessType) continue;
      const val = PIECE_VALUES[p.chessType];
      if (p.color === 'w') wMat += val;
      else bMat += val;
    }
  }
  return {
    wCaptured: Math.max(0, 39 - bMat),
    bCaptured: Math.max(0, 39 - wMat),
    materialDiff: wMat - bMat,
  };
}

export function hasInsufficientMaterial(board: Board): boolean {
  const wPieces: Array<{ type: ChessPieceType; r: number; c: number }> = [];
  const bPieces: Array<{ type: ChessPieceType; r: number; c: number }> = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      const p = board[r][c];
      if (!p?.chessType || p.chessType === 'k') continue;
      if (p.color === 'w') wPieces.push({ type: p.chessType, r, c });
      else bPieces.push({ type: p.chessType, r, c });
    }
  }

  const total = wPieces.length + bPieces.length;
  if (total === 0) return true; // K vs K
  if (total === 1) {
    const only = wPieces[0] ?? bPieces[0];
    return only.type === 'b' || only.type === 'n'; // K+B or K+N vs K
  }
  if (
    total === 2 &&
    wPieces.length === 1 &&
    bPieces.length === 1 &&
    wPieces[0].type === 'b' &&
    bPieces[0].type === 'b'
  ) {
    const wColor = (wPieces[0].r + wPieces[0].c) % 2;
    const bColor = (bPieces[0].r + bPieces[0].c) % 2;
    return wColor === bColor; // Same-colored bishops
  }
  return false;
}

export function evaluateChessGameEnd(
  board: Board,
  turnAfter: Color,
  meta: ChessMeta,
  halfMoveClock: number,
  positionCounts?: Record<string, number>,
): { status: GameStatus; endReason?: EndReason } {
  const legal = getChessLegalMoves(board, turnAfter, meta, false);
  if (legal.length === 0) {
    if (isInCheck(board, turnAfter)) {
      return {
        status: turnAfter === 'w' ? 'black_win' : 'white_win',
        endReason: 'checkmate',
      };
    }
    return { status: 'draw', endReason: 'stalemate' };
  }

  if (hasInsufficientMaterial(board)) {
    return { status: 'draw', endReason: 'insufficient_material' };
  }

  if (halfMoveClock >= 100) {
    return { status: 'draw', endReason: 'fifty_move' };
  }

  if (positionCounts) {
    const hash = chessPositionHash(board, turnAfter, meta);
    if ((positionCounts[hash] ?? 0) >= 3) {
      return { status: 'draw', endReason: 'repetition' };
    }
  }

  return { status: 'active' };
}

export function findMatchingChessMove(
  legalMoves: Move[],
  from: Square,
  to: Square,
  promotion?: ChessPieceType,
): Move | null {
  const matches = legalMoves.filter(
    (m) => sameSquare(m.from, from) && sameSquare(m.to, to),
  );
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];
  const wanted = promotion ?? 'q';
  return matches.find((m) => m.promotion === wanted) ?? matches[0];
}

export function isChessPromotionMove(
  board: Board,
  from: Square,
  to: Square,
): boolean {
  const piece = board[from.r]?.[from.c];
  if (!piece || piece.chessType !== 'p') return false;
  return (piece.color === 'w' && to.r === 0) || (piece.color === 'b' && to.r === 7);
}

/**
 * Generates relaxed Chess.com-style premove candidate squares for a piece
 * ignoring blockers/checks so players can queue captures or recaptures in advance.
 */
export function getChessPremoveTargets(board: Board, from: Square): Square[] {
  const piece = board[from.r]?.[from.c];
  if (!piece?.chessType) return [];
  const targets: Square[] = [];
  const add = (r: number, c: number) => {
    if (inBounds(r, c) && !(r === from.r && c === from.c)) {
      targets.push({ r, c });
    }
  };

  const t = piece.chessType;
  if (t === 'p') {
    const dir = piece.color === 'w' ? -1 : 1;
    const startRow = piece.color === 'w' ? 6 : 1;
    add(from.r + dir, from.c);
    add(from.r + dir, from.c - 1);
    add(from.r + dir, from.c + 1);
    if (from.r === startRow) add(from.r + dir * 2, from.c);
  } else if (t === 'n') {
    for (const [dr, dc] of KNIGHT_OFFSETS) add(from.r + dr, from.c + dc);
  } else if (t === 'k') {
    for (const [dr, dc] of ALL_DIRS) add(from.r + dr, from.c + dc);
    const homeRow = piece.color === 'w' ? 7 : 0;
    if (from.r === homeRow && from.c === 4) {
      add(homeRow, 6);
      add(homeRow, 2);
    }
  } else {
    const dirs = t === 'b' ? BISHOP_DIRS : t === 'r' ? ROOK_DIRS : ALL_DIRS;
    for (const [dr, dc] of dirs) {
      let nr = from.r + dr;
      let nc = from.c + dc;
      while (inBounds(nr, nc)) {
        add(nr, nc);
        nr += dr;
        nc += dc;
      }
    }
  }

  return targets;
}
