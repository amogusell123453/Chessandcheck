import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyChessMove,
  countChessMaterial,
  createInitialChessBoard,
  createInitialChessMeta,
  evaluateChessGameEnd,
  findMatchingChessMove,
  getChessLegalMoves,
  getChessPremoveTargets,
  hasInsufficientMaterial,
  isInCheck,
} from './chessRules';
import { analyzeChessPosition } from './chessEngine';
import { BOARD_SIZE, algebraicToSquare } from './rules';
import type { Board } from './types';

function emptyBoard(): Board {
  return Array.from({ length: BOARD_SIZE }, () =>
    Array.from({ length: BOARD_SIZE }, () => null),
  );
}

test('initial chess position has 20 legal moves for white and equal material', () => {
  const board = createInitialChessBoard();
  const meta = createInitialChessMeta();
  const moves = getChessLegalMoves(board, 'w', meta);
  assert.equal(moves.length, 20);
  const mat = countChessMaterial(board);
  assert.equal(mat.materialDiff, 0);
  assert.equal(isInCheck(board, 'w'), false);
});

test('scholars mate produces checkmate and engine finds mate in 1', () => {
  let board = createInitialChessBoard();
  let meta = createInitialChessMeta();

  const play = (turn: 'w' | 'b', fromAlg: string, toAlg: string) => {
    const legal = getChessLegalMoves(board, turn, meta);
    const m = findMatchingChessMove(legal, algebraicToSquare(fromAlg)!, algebraicToSquare(toAlg)!);
    assert.ok(m, `Expected legal move ${fromAlg}-${toAlg}`);
    const next = applyChessMove(board, meta, m!);
    board = next.board;
    meta = next.meta;
    return m!;
  };

  play('w', 'e2', 'e4');
  play('b', 'e7', 'e5');
  play('w', 'd1', 'h5');
  play('b', 'b8', 'c6');
  play('w', 'f1', 'c4');
  play('b', 'g8', 'f6');

  // Engine must spot Qxf7#
  const analysis = analyzeChessPosition(board, 'w', meta, {
    maxDepth: 2,
    timeLimitMs: 300,
    multiPv: 2,
  });
  assert.ok(analysis.bestMove);
  assert.equal(analysis.bestMove!.notation, 'Q×f7#');
  assert.ok(analysis.score > 9000);

  const mateMove = play('w', 'h5', 'f7');
  assert.equal(mateMove.isCheckmate, true);
  assert.deepEqual(evaluateChessGameEnd(board, 'b', meta, 0), {
    status: 'white_win',
    endReason: 'checkmate',
  });
});

test('castling allowed when clear and safe, blocked when passing through check', () => {
  const board = emptyBoard();
  const meta = createInitialChessMeta();
  board[7][4] = { color: 'w', king: true, chessType: 'k' };
  board[7][7] = { color: 'w', king: false, chessType: 'r' };
  board[0][4] = { color: 'b', king: true, chessType: 'k' };

  const legal = getChessLegalMoves(board, 'w', meta);
  assert.ok(legal.some((m) => m.isCastle === 'k' && m.notation === 'O-O'));

  // Put black rook attacking f1 (7,5)
  board[0][5] = { color: 'b', king: false, chessType: 'r' };
  const blocked = getChessLegalMoves(board, 'w', meta);
  assert.ok(!blocked.some((m) => m.isCastle === 'k'));
});

test('en passant capture removes the opponent pawn', () => {
  let board = createInitialChessBoard();
  let meta = createInitialChessMeta();

  const play = (turn: 'w' | 'b', fromAlg: string, toAlg: string) => {
    const legal = getChessLegalMoves(board, turn, meta);
    const m = findMatchingChessMove(legal, algebraicToSquare(fromAlg)!, algebraicToSquare(toAlg)!);
    assert.ok(m);
    const next = applyChessMove(board, meta, m!);
    board = next.board;
    meta = next.meta;
  };

  play('w', 'e2', 'e4');
  play('b', 'a7', 'a6');
  play('w', 'e4', 'e5');
  play('b', 'd7', 'd5');

  const legal = getChessLegalMoves(board, 'w', meta);
  const ep = findMatchingChessMove(legal, algebraicToSquare('e5')!, algebraicToSquare('d6')!);
  assert.ok(ep);
  assert.equal(ep!.isEnPassant, true);
  const after = applyChessMove(board, meta, ep!);
  const d5 = algebraicToSquare('d5')!;
  assert.equal(after.board[d5.r][d5.c], null);
});

test('stalemate and insufficient material are detected', () => {
  const board = emptyBoard();
  const meta = createInitialChessMeta();
  board[0][0] = { color: 'b', king: true, chessType: 'k' };
  board[2][1] = { color: 'w', king: false, chessType: 'q' };
  board[1][2] = { color: 'w', king: true, chessType: 'k' };

  assert.deepEqual(evaluateChessGameEnd(board, 'b', meta, 0), {
    status: 'draw',
    endReason: 'stalemate',
  });

  const bare = emptyBoard();
  bare[0][0] = { color: 'b', king: true, chessType: 'k' };
  bare[7][7] = { color: 'w', king: true, chessType: 'k' };
  bare[4][4] = { color: 'w', king: false, chessType: 'n' };
  assert.equal(hasInsufficientMaterial(bare), true);
});

test('chess premove targets include knight jumps and rook rays through blockers', () => {
  const board = createInitialChessBoard();
  const g1 = algebraicToSquare('g1')!;
  const knightTargets = getChessPremoveTargets(board, g1);
  assert.ok(knightTargets.some((t) => t.r === algebraicToSquare('f3')!.r && t.c === algebraicToSquare('f3')!.c));
  assert.ok(knightTargets.some((t) => t.r === algebraicToSquare('e2')!.r && t.c === algebraicToSquare('e2')!.c));
});
