import type {
  Board,
  Color,
  EndReason,
  GameState,
  GameStatus,
  Move,
  Piece,
  RulesVariant,
  Square,
} from './types';

export const BOARD_SIZE = 8;

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

const ALL_DIRS: ReadonlyArray<[number, number]> = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

export function inBounds(r: number, c: number): boolean {
  return r >= 0 && r < BOARD_SIZE && c >= 0 && c < BOARD_SIZE;
}

export function isDarkSquare(r: number, c: number): boolean {
  return (r + c) % 2 === 1;
}

export function oppositeColor(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}

export function squareToAlgebraic(sq: Square): string {
  return `${FILES[sq.c]}${BOARD_SIZE - sq.r}`;
}

export function algebraicToSquare(text: string): Square | null {
  if (text.length !== 2) return null;
  const c = FILES.indexOf(text[0].toLowerCase());
  const rank = Number(text[1]);
  if (c < 0 || Number.isNaN(rank) || rank < 1 || rank > 8) return null;
  return { r: BOARD_SIZE - rank, c };
}

export function squareKey(sq: Square): string {
  return `${sq.r},${sq.c}`;
}

export function sameSquare(a: Square | null | undefined, b: Square | null | undefined): boolean {
  return Boolean(a && b && a.r === b.r && a.c === b.c);
}

export function createInitialBoard(): Board {
  const board: Board = Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = 0; c < BOARD_SIZE; c++) {
      if (!isDarkSquare(r, c)) continue;
      if (r < 3) {
        board[r][c] = { color: 'b', king: false };
      } else if (r > 4) {
        board[r][c] = { color: 'w', king: false };
      }
    }
  }
  return board;
}

export function cloneBoard(board: Board): Board {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function isPromotionRow(r: number, color: Color): boolean {
  return color === 'w' ? r === 0 : r === BOARD_SIZE - 1;
}

export function formatMoveNotation(path: Square[], isCapture: boolean): string {
  const sep = isCapture ? '×' : '-';
  return path.map(squareToAlgebraic).join(sep);
}

export function positionHash(board: Board, turn: Color): string {
  let out = turn;
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = (r + 1) % 2; c < BOARD_SIZE; c += 2) {
      const p = board[r][c];
      if (!p) out += '.';
      else if (p.color === 'w') out += p.king ? 'W' : 'w';
      else out += p.king ? 'B' : 'b';
    }
  }
  return out;
}

export function createInitialGameState(rules: RulesVariant = 'ukrainian'): GameState {
  const board = createInitialBoard();
  const hash = positionHash(board, 'w');
  return {
    board,
    turn: 'w',
    rules,
    quietHalfMoves: 0,
    positionCounts: { [hash]: 1 },
    status: 'active',
    moveCount: 0,
  };
}

function makeMoveObject(path: Square[], captures: Square[], promoted: boolean): Move {
  return {
    from: path[0],
    to: path[path.length - 1],
    path,
    captures,
    promoted,
    notation: formatMoveNotation(path, captures.length > 0),
  };
}

/**
 * Generates all legal capture sequences for a single piece starting at (r, c).
 * Handles:
 * - Ukrainian/Russian 8x8: men capture all 4 dirs, promote mid-chain & continue as flying king,
 *   flying kings capture at any range and land on any empty square beyond enemy piece.
 * - English 8x8: men capture forward only, kings capture 1 step in 4 dirs, promotion ends turn.
 */
function getCapturesForPiece(
  board: Board,
  r: number,
  c: number,
  piece: Piece,
  rules: RulesVariant,
): Move[] {
  const results: Move[] = [];
  const enemy = oppositeColor(piece.color);
  const forwardDir = piece.color === 'w' ? -1 : 1;

  function dfs(
    curR: number,
    curC: number,
    isKing: boolean,
    capturedKeys: Set<string>,
    path: Square[],
    captures: Square[],
    promoted: boolean,
  ): void {
    let foundNext = false;

    if (rules === 'ukrainian') {
      if (!isKing) {
        for (const [dr, dc] of ALL_DIRS) {
          const midR = curR + dr;
          const midC = curC + dc;
          const landR = curR + dr * 2;
          const landC = curC + dc * 2;
          if (!inBounds(landR, landC)) continue;
          const midPiece = board[midR][midC];
          const midKey = `${midR},${midC}`;
          if (!midPiece || midPiece.color !== enemy || capturedKeys.has(midKey)) continue;
          const landCell = board[landR][landC];
          // Landing square must be empty (or the original starting square if looping back)
          const isOrigin = landR === r && landC === c;
          if (landCell !== null && !isOrigin) continue;

          foundNext = true;
          const nextKing = isPromotionRow(landR, piece.color);
          const nextCaptured = new Set(capturedKeys);
          nextCaptured.add(midKey);
          dfs(
            landR,
            landC,
            nextKing,
            nextCaptured,
            [...path, { r: landR, c: landC }],
            [...captures, { r: midR, c: midC }],
            promoted || nextKing,
          );
        }
      } else {
        // Flying king capture
        for (const [dr, dc] of ALL_DIRS) {
          let sr = curR + dr;
          let sc = curC + dc;
          let enemySq: Square | null = null;

          while (inBounds(sr, sc)) {
            const key = `${sr},${sc}`;
            const cell = board[sr][sc];
            const isOrigin = sr === r && sc === c;

            if (cell && !isOrigin) {
              if (capturedKeys.has(key)) {
                // Already captured piece stays as an obstacle until end of turn (classic Turkish strike rule)
                break;
              }
              if (cell.color === piece.color) {
                break;
              }
              if (enemySq) {
                // Second enemy piece blocks further travel
                break;
              }
              enemySq = { r: sr, c: sc };
              sr += dr;
              sc += dc;
              continue;
            }

            if (enemySq) {
              // Valid empty landing square beyond enemySq
              foundNext = true;
              const midKey = `${enemySq.r},${enemySq.c}`;
              const nextCaptured = new Set(capturedKeys);
              nextCaptured.add(midKey);
              dfs(
                sr,
                sc,
                true,
                nextCaptured,
                [...path, { r: sr, c: sc }],
                [...captures, enemySq],
                promoted,
              );
            }

            sr += dr;
            sc += dc;
          }
        }
      }
    } else {
      // English checkers: men capture forward only, kings capture 1 step any dir, promotion ends chain
      const dirs = isKing ? ALL_DIRS : [[forwardDir, -1], [forwardDir, 1]];
      for (const [dr, dc] of dirs) {
        const midR = curR + dr;
        const midC = curC + dc;
        const landR = curR + dr * 2;
        const landC = curC + dc * 2;
        if (!inBounds(landR, landC)) continue;
        const midPiece = board[midR][midC];
        const midKey = `${midR},${midC}`;
        if (!midPiece || midPiece.color !== enemy || capturedKeys.has(midKey)) continue;
        const landCell = board[landR][landC];
        const isOrigin = landR === r && landC === c;
        if (landCell !== null && !isOrigin) continue;

        foundNext = true;
        const justPromoted = !isKing && isPromotionRow(landR, piece.color);
        const nextCaptured = new Set(capturedKeys);
        nextCaptured.add(midKey);
        const nextPath = [...path, { r: landR, c: landC }];
        const nextCaptures = [...captures, { r: midR, c: midC }];
        if (justPromoted) {
          // In English checkers, promotion ends the turn immediately
          results.push(makeMoveObject(nextPath, nextCaptures, true));
        } else {
          dfs(landR, landC, isKing, nextCaptured, nextPath, nextCaptures, promoted);
        }
      }
    }

    if (!foundNext && captures.length > 0) {
      results.push(makeMoveObject(path, captures, promoted));
    }
  }

  dfs(r, c, piece.king, new Set<string>(), [{ r, c }], [], false);
  return results;
}

function getQuietMovesForPiece(
  board: Board,
  r: number,
  c: number,
  piece: Piece,
  rules: RulesVariant,
): Move[] {
  const moves: Move[] = [];
  const forwardDir = piece.color === 'w' ? -1 : 1;

  if (!piece.king) {
    for (const dc of [-1, 1]) {
      const nr = r + forwardDir;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] === null) {
        const promoted = isPromotionRow(nr, piece.color);
        moves.push(makeMoveObject([{ r, c }, { r: nr, c: nc }], [], promoted));
      }
    }
  } else if (rules === 'ukrainian') {
    // Flying king quiet moves
    for (const [dr, dc] of ALL_DIRS) {
      let nr = r + dr;
      let nc = c + dc;
      while (inBounds(nr, nc) && board[nr][nc] === null) {
        moves.push(makeMoveObject([{ r, c }, { r: nr, c: nc }], [], false));
        nr += dr;
        nc += dc;
      }
    }
  } else {
    // English king: 1 step diagonally
    for (const [dr, dc] of ALL_DIRS) {
      const nr = r + dr;
      const nc = c + dc;
      if (inBounds(nr, nc) && board[nr][nc] === null) {
        moves.push(makeMoveObject([{ r, c }, { r: nr, c: nc }], [], false));
      }
    }
  }

  return moves;
}

export function getLegalMoves(board: Board, turn: Color, rules: RulesVariant): Move[] {
  const captures: Move[] = [];
  const quiet: Move[] = [];

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = (r + 1) % 2; c < BOARD_SIZE; c += 2) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;

      const pieceCaptures = getCapturesForPiece(board, r, c, piece, rules);
      if (pieceCaptures.length > 0) {
        captures.push(...pieceCaptures);
      } else if (captures.length === 0) {
        quiet.push(...getQuietMovesForPiece(board, r, c, piece, rules));
      }
    }
  }

  return captures.length > 0 ? captures : quiet;
}

export function getLegalCapturesOnly(board: Board, turn: Color, rules: RulesVariant): Move[] {
  const captures: Move[] = [];
  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = (r + 1) % 2; c < BOARD_SIZE; c += 2) {
      const piece = board[r][c];
      if (!piece || piece.color !== turn) continue;
      captures.push(...getCapturesForPiece(board, r, c, piece, rules));
    }
  }
  return captures;
}

export function applyMoveToBoard(board: Board, move: Move): Board {
  const next = cloneBoard(board);
  const moving = next[move.from.r][move.from.c];
  if (!moving) return next;

  next[move.from.r][move.from.c] = null;
  for (const cap of move.captures) {
    next[cap.r][cap.c] = null;
  }

  next[move.to.r][move.to.c] = {
    color: moving.color,
    king: moving.king || move.promoted,
  };
  return next;
}

export function countPieces(board: Board): {
  wMen: number;
  wKings: number;
  bMen: number;
  bKings: number;
  wTotal: number;
  bTotal: number;
  materialDiff: number;
} {
  let wMen = 0;
  let wKings = 0;
  let bMen = 0;
  let bKings = 0;

  for (let r = 0; r < BOARD_SIZE; r++) {
    for (let c = (r + 1) % 2; c < BOARD_SIZE; c += 2) {
      const p = board[r][c];
      if (!p) continue;
      if (p.color === 'w') {
        if (p.king) wKings++;
        else wMen++;
      } else {
        if (p.king) bKings++;
        else bMen++;
      }
    }
  }

  const wTotal = wMen + wKings;
  const bTotal = bMen + bKings;
  const materialDiff = wMen + wKings * 3 - (bMen + bKings * 3);
  return { wMen, wKings, bMen, bKings, wTotal, bTotal, materialDiff };
}

export function evaluateGameEnd(
  board: Board,
  turnAfter: Color,
  rules: RulesVariant,
  quietHalfMoves: number,
  positionCounts?: Record<string, number>,
): { status: GameStatus; endReason?: EndReason } {
  const counts = countPieces(board);
  if (counts.wTotal === 0) return { status: 'black_win', endReason: 'no_pieces' };
  if (counts.bTotal === 0) return { status: 'white_win', endReason: 'no_pieces' };

  const legal = getLegalMoves(board, turnAfter, rules);
  if (legal.length === 0) {
    return {
      status: turnAfter === 'w' ? 'black_win' : 'white_win',
      endReason: 'no_moves',
    };
  }

  if (quietHalfMoves >= 30) {
    return { status: 'draw', endReason: 'quiet_draw' };
  }

  if (positionCounts) {
    const hash = positionHash(board, turnAfter);
    if ((positionCounts[hash] ?? 0) >= 3) {
      return { status: 'draw', endReason: 'repetition' };
    }
  }

  return { status: 'active' };
}

export function findMatchingMove(
  legalMoves: Move[],
  from: Square,
  to: Square,
): Move | null {
  const matches = legalMoves.filter(
    (m) => sameSquare(m.from, from) && sameSquare(m.to, to),
  );
  if (matches.length === 0) return null;
  if (matches.length === 1) return matches[0];
  // If multiple capture chains share the same start/end square, prefer the one capturing the most pieces
  return matches.reduce((best, cur) =>
    cur.captures.length > best.captures.length ? cur : best,
  );
}

export function movesEqual(a: Move | null | undefined, b: Move | null | undefined): boolean {
  if (!a || !b) return false;
  if (!sameSquare(a.from, b.from) || !sameSquare(a.to, b.to)) return false;
  if (a.captures.length !== b.captures.length) return false;
  for (let i = 0; i < a.captures.length; i++) {
    if (!sameSquare(a.captures[i], b.captures[i])) return false;
  }
  return true;
}

/**
 * Generates relaxed candidate squares for queuing a Chess.com-style premove
 * on any dark square reachable diagonally by the piece.
 */
export function getPremoveTargets(
  board: Board,
  from: Square,
  rules: RulesVariant,
): Square[] {
  const piece = board[from.r]?.[from.c];
  if (!piece) return [];

  const targets: Square[] = [];
  const seen = new Set<string>();
  const add = (r: number, c: number) => {
    if (!inBounds(r, c) || !isDarkSquare(r, c)) return;
    if (r === from.r && c === from.c) return;
    const key = `${r},${c}`;
    if (seen.has(key)) return;
    seen.add(key);
    targets.push({ r, c });
  };

  if (piece.king && rules === 'ukrainian') {
    for (const [dr, dc] of ALL_DIRS) {
      let nr = from.r + dr;
      let nc = from.c + dc;
      while (inBounds(nr, nc)) {
        add(nr, nc);
        nr += dr;
        nc += dc;
      }
    }
  } else {
    const forwardDir = piece.color === 'w' ? -1 : 1;
    const moveDirs = piece.king ? ALL_DIRS : [[forwardDir, -1], [forwardDir, 1]];
    const capDirs = rules === 'ukrainian' ? ALL_DIRS : moveDirs;
    for (const [dr, dc] of moveDirs) {
      add(from.r + dr, from.c + dc);
    }
    for (const [dr, dc] of capDirs) {
      add(from.r + dr * 2, from.c + dc * 2);
    }
  }

  return targets;
}
