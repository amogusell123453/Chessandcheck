import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BOARD_SIZE,
  algebraicToSquare,
  applyMoveToBoard,
  countPieces,
  createInitialBoard,
  evaluateGameEnd,
  findMatchingMove,
  getLegalMoves,
  getPremoveTargets,
} from './rules';
import {
  analyzePosition,
  calculateAccuracy,
  classifyMove,
  formatEvalScore,
  scoreToWinPct,
} from './engine';
import type { Board } from './types';

function emptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
}

test('initial board has 12 white and 12 black men on dark squares', () => {
  const board = createInitialBoard();
  const counts = countPieces(board);
  assert.equal(counts.wMen, 12);
  assert.equal(counts.bMen, 12);
  assert.equal(counts.wKings, 0);
  assert.equal(counts.bKings, 0);
  assert.equal(counts.materialDiff, 0);
});

test('opening position gives white 7 legal quiet moves', () => {
  const board = createInitialBoard();
  const moves = getLegalMoves(board, 'w', 'ukrainian');
  assert.equal(moves.length, 7);
  assert.ok(moves.every((m) => m.captures.length === 0));
});

test('ukrainian rules enforce mandatory capture including backward capture', () => {
  const board = emptyBoard();
  const wSq = algebraicToSquare('d4')!;
  const bSq = algebraicToSquare('c3')!;
  board[wSq.r][wSq.c] = { color: 'w', king: false };
  board[bSq.r][bSq.c] = { color: 'b', king: false };

  // Ukrainian: man can capture backward (d4 x b2)
  const ukrMoves = getLegalMoves(board, 'w', 'ukrainian');
  assert.equal(ukrMoves.length, 1);
  assert.equal(ukrMoves[0].notation, 'd4×b2');

  // English: man CANNOT capture backward
  const engMoves = getLegalMoves(board, 'w', 'english');
  assert.ok(engMoves.every((m) => m.captures.length === 0));
  assert.equal(engMoves.length, 2);
});

test('ukrainian rules promote mid-capture chain and continue as flying king', () => {
  const board = emptyBoard();
  const w = algebraicToSquare('c7')!;
  const b1 = algebraicToSquare('d8'); // unused edge
  assert.equal(b1?.r, 0);
  const wStart = algebraicToSquare('b6')!;
  const bTop = algebraicToSquare('c7')!;
  const bLong = algebraicToSquare('f6')!;
  board[wStart.r][wStart.c] = { color: 'w', king: false };
  board[bTop.r][bTop.c] = { color: 'b', king: false };
  board[bLong.r][bLong.c] = { color: 'b', king: false };

  // b6 captures c7 -> lands on d8 (becomes flying king!) -> captures f6 -> lands on g5 or h4
  const moves = getLegalMoves(board, 'w', 'ukrainian');
  assert.ok(moves.length >= 2);
  assert.ok(moves.every((m) => m.captures.length === 2 && m.promoted));
  assert.ok(moves.some((m) => m.notation === 'b6×d8×g5'));
  assert.ok(moves.some((m) => m.notation === 'b6×d8×h4'));

  // Unused check var guard
  assert.ok(w.r === 1);
});

test('english rules end capture turn immediately upon promotion', () => {
  const board = emptyBoard();
  const wStart = algebraicToSquare('b6')!;
  const bTop = algebraicToSquare('c7')!;
  const bBack = algebraicToSquare('e7')!;
  board[wStart.r][wStart.c] = { color: 'w', king: false };
  board[bTop.r][bTop.c] = { color: 'b', king: false };
  board[bBack.r][bBack.c] = { color: 'b', king: false };

  const moves = getLegalMoves(board, 'w', 'english');
  assert.equal(moves.length, 1);
  assert.equal(moves[0].notation, 'b6×d8');
  assert.equal(moves[0].captures.length, 1);
  assert.equal(moves[0].promoted, true);
});

test('flying king moves across entire empty diagonal in ukrainian rules', () => {
  const board = emptyBoard();
  const wKing = algebraicToSquare('a1')!;
  board[wKing.r][wKing.c] = { color: 'w', king: true };
  board[0][1] = { color: 'b', king: false };

  const moves = getLegalMoves(board, 'w', 'ukrainian');
  assert.equal(moves.length, 7); // b2, c3, d4, e5, f6, g7, h8
});

test('evaluateGameEnd detects no_pieces and no_moves correctly', () => {
  const board = emptyBoard();
  const w = algebraicToSquare('d4')!;
  board[w.r][w.c] = { color: 'w', king: false };
  assert.deepEqual(evaluateGameEnd(board, 'b', 'ukrainian', 0), {
    status: 'white_win',
    endReason: 'no_pieces',
  });

  // Blocked black man on a7
  const blockBoard = emptyBoard();
  const bCorner = algebraicToSquare('a1')!;
  // Put black piece at a1 (no move) wait black moves toward rank 1, so rank 1 means promotion; put white blocking b2 & c3 for black at a3
  const bMan = algebraicToSquare('a7')!;
  const w1 = algebraicToSquare('b6')!;
  const w2 = algebraicToSquare('c5')!;
  blockBoard[bMan.r][bMan.c] = { color: 'b', king: false };
  blockBoard[w1.r][w1.c] = { color: 'w', king: false };
  blockBoard[w2.r][w2.c] = { color: 'w', king: false };
  assert.deepEqual(evaluateGameEnd(blockBoard, 'b', 'ukrainian', 0), {
    status: 'white_win',
    endReason: 'no_moves',
  });
  assert.ok(bCorner.r === 7);
});

test('engine finds immediate winning capture and formats eval score', () => {
  const board = emptyBoard();
  const w = algebraicToSquare('c3')!;
  const b = algebraicToSquare('d4')!;
  board[w.r][w.c] = { color: 'w', king: false };
  board[b.r][b.c] = { color: 'b', king: false };

  const analysis = analyzePosition(board, 'w', 'ukrainian', {
    maxDepth: 4,
    timeLimitMs: 250,
    multiPv: 2,
  });
  assert.ok(analysis.bestMove);
  assert.equal(analysis.bestMove?.notation, 'c3×e5');
  assert.ok(analysis.score > 5000);
  assert.ok(formatEvalScore(analysis.score, analysis.mateIn).includes('M'));
});

test('classifyMove and calculateAccuracy behave monotonically', () => {
  const dummyMove = {
    from: { r: 5, c: 2 },
    to: { r: 4, c: 3 },
    path: [{ r: 5, c: 2 }, { r: 4, c: 3 }],
    captures: [],
    promoted: false,
    notation: 'c3-d4',
  };
  const otherMove = {
    ...dummyMove,
    from: { r: 5, c: 0 },
    to: { r: 4, c: 1 },
    path: [{ r: 5, c: 0 }, { r: 4, c: 1 }],
    notation: 'a3-b4',
  };

  const best = classifyMove('w', 50, 50, dummyMove, dummyMove);
  assert.equal(best.classification, 'best');

  const blunder = classifyMove('w', 150, -350, otherMove, dummyMove);
  assert.equal(blunder.classification, 'blunder');
  assert.ok(blunder.evalDropWinPct > 22);

  assert.ok(scoreToWinPct(0) > 49.9 && scoreToWinPct(0) < 50.1);

  const acc = calculateAccuracy([
    {
      move: dummyMove,
      color: 'w',
      boardAfter: createInitialBoard(),
      turnAfter: 'b',
      quietHalfMovesAfter: 1,
      classification: 'best',
      evalDropWinPct: 0,
    },
    {
      move: otherMove,
      color: 'b',
      boardAfter: createInitialBoard(),
      turnAfter: 'w',
      quietHalfMovesAfter: 2,
      classification: 'blunder',
      evalDropWinPct: 35,
    },
  ]);
  assert.ok((acc.white ?? 0) > 95);
  assert.ok((acc.black ?? 100) < 30);
});

test('premove targets allow diagonal forward/capture squares even through occupied tiles', () => {
  const board = createInitialBoard();
  const c3 = algebraicToSquare('c3')!;
  const targets = getPremoveTargets(board, c3, 'ukrainian');
  assert.ok(targets.some((t) => t.r === algebraicToSquare('d4')!.r && t.c === algebraicToSquare('d4')!.c));
  assert.ok(targets.some((t) => t.r === algebraicToSquare('e5')!.r && t.c === algebraicToSquare('e5')!.c));

  const legal = getLegalMoves(board, 'w', 'ukrainian');
  const match = findMatchingMove(legal, c3, algebraicToSquare('d4')!);
  assert.ok(match);
  const next = applyMoveToBoard(board, match!);
  assert.equal(next[c3.r][c3.c], null);
});
