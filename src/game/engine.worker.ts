import { analyzePosition, pickAiMove } from './engine';
import { analyzeChessPosition, pickChessAiMove } from './chessEngine';
import type { Board, ChessMeta, Color, GameKind, RulesVariant } from './types';

export type WorkerRequest =
  | {
      id: number;
      type: 'analyze';
      gameKind?: GameKind;
      board: Board;
      turn: Color;
      rules: RulesVariant;
      chessMeta?: ChessMeta;
      maxDepth: number;
      timeLimitMs: number;
      multiPv: number;
    }
  | {
      id: number;
      type: 'pickMove';
      gameKind?: GameKind;
      board: Board;
      turn: Color;
      rules: RulesVariant;
      chessMeta?: ChessMeta;
      depth: number;
      timeMs: number;
      noiseCp: number;
    };

export type WorkerResponse =
  | {
      id: number;
      type: 'analyze';
      result: ReturnType<typeof analyzePosition>;
    }
  | {
      id: number;
      type: 'pickMove';
      result: ReturnType<typeof pickAiMove>;
    };

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const req = event.data;
  const isChess = req.gameKind === 'chess' && req.chessMeta;

  if (req.type === 'analyze') {
    const result = isChess
      ? analyzeChessPosition(req.board, req.turn, req.chessMeta!, {
          maxDepth: req.maxDepth,
          timeLimitMs: req.timeLimitMs,
          multiPv: req.multiPv,
        })
      : analyzePosition(req.board, req.turn, req.rules, {
          maxDepth: req.maxDepth,
          timeLimitMs: req.timeLimitMs,
          multiPv: req.multiPv,
        });
    const res: WorkerResponse = { id: req.id, type: 'analyze', result };
    self.postMessage(res);
  } else if (req.type === 'pickMove') {
    const result = isChess
      ? pickChessAiMove(
          req.board,
          req.turn,
          req.chessMeta!,
          req.depth,
          req.timeMs,
          req.noiseCp,
        )
      : pickAiMove(
          req.board,
          req.turn,
          req.rules,
          req.depth,
          req.timeMs,
          req.noiseCp,
        );
    const res: WorkerResponse = { id: req.id, type: 'pickMove', result };
    self.postMessage(res);
  }
};
