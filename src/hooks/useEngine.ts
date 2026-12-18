import { useCallback, useEffect, useRef } from 'react';
import { analyzePosition, pickAiMove } from '../game/engine';
import { analyzeChessPosition, pickChessAiMove } from '../game/chessEngine';
import type { WorkerRequest, WorkerResponse } from '../game/engine.worker';
import type {
  Board,
  ChessMeta,
  Color,
  EngineAnalysis,
  GameKind,
  Move,
  RulesVariant,
} from '../game/types';

export function useEngine() {
  const workerRef = useRef<Worker | null>(null);
  const nextIdRef = useRef(1);
  const pendingRef = useRef(
    new Map<
      number,
      {
        resolve: (value: unknown) => void;
        type: 'analyze' | 'pickMove';
      }
    >(),
  );

  useEffect(() => {
    try {
      const worker = new Worker(
        new URL('../game/engine.worker.ts', import.meta.url),
        { type: 'module' },
      );
      worker.onmessage = (event: MessageEvent<WorkerResponse>) => {
        const res = event.data;
        const entry = pendingRef.current.get(res.id);
        if (!entry) return;
        pendingRef.current.delete(res.id);
        entry.resolve(res.result);
      };
      worker.onerror = () => {
        workerRef.current = null;
      };
      workerRef.current = worker;
    } catch {
      workerRef.current = null;
    }

    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      pendingRef.current.clear();
    };
  }, []);

  const runAnalyze = useCallback(
    (
      board: Board,
      turn: Color,
      rules: RulesVariant,
      options?: {
        gameKind?: GameKind;
        chessMeta?: ChessMeta;
        maxDepth?: number;
        timeLimitMs?: number;
        multiPv?: number;
      },
    ): Promise<EngineAnalysis> => {
      const gameKind = options?.gameKind ?? 'checkers';
      const chessMeta = options?.chessMeta;
      const maxDepth = options?.maxDepth ?? (gameKind === 'chess' ? 3 : 6);
      const timeLimitMs = options?.timeLimitMs ?? 380;
      const multiPv = options?.multiPv ?? 3;

      const worker = workerRef.current;
      if (!worker) {
        return new Promise((resolve) => {
          setTimeout(() => {
            if (gameKind === 'chess' && chessMeta) {
              resolve(
                analyzeChessPosition(board, turn, chessMeta, {
                  maxDepth,
                  timeLimitMs,
                  multiPv,
                }),
              );
            } else {
              resolve(
                analyzePosition(board, turn, rules, {
                  maxDepth,
                  timeLimitMs,
                  multiPv,
                }),
              );
            }
          }, 0);
        });
      }

      const id = nextIdRef.current++;
      return new Promise((resolve) => {
        pendingRef.current.set(id, {
          resolve: resolve as (v: unknown) => void,
          type: 'analyze',
        });
        const msg: WorkerRequest = {
          id,
          type: 'analyze',
          gameKind,
          board,
          turn,
          rules,
          chessMeta,
          maxDepth,
          timeLimitMs,
          multiPv,
        };
        worker.postMessage(msg);
      });
    },
    [],
  );

  const runPickMove = useCallback(
    (
      board: Board,
      turn: Color,
      rules: RulesVariant,
      depth: number,
      timeMs: number,
      noiseCp: number,
      options?: { gameKind?: GameKind; chessMeta?: ChessMeta },
    ): Promise<{ move: Move | null; analysis: EngineAnalysis }> => {
      const gameKind = options?.gameKind ?? 'checkers';
      const chessMeta = options?.chessMeta;
      const worker = workerRef.current;
      if (!worker) {
        return new Promise((resolve) => {
          setTimeout(() => {
            if (gameKind === 'chess' && chessMeta) {
              resolve(
                pickChessAiMove(board, turn, chessMeta, depth, timeMs, noiseCp),
              );
            } else {
              resolve(
                pickAiMove(board, turn, rules, depth, timeMs, noiseCp),
              );
            }
          }, 0);
        });
      }

      const id = nextIdRef.current++;
      return new Promise((resolve) => {
        pendingRef.current.set(id, {
          resolve: resolve as (v: unknown) => void,
          type: 'pickMove',
        });
        const msg: WorkerRequest = {
          id,
          type: 'pickMove',
          gameKind,
          board,
          turn,
          rules,
          chessMeta,
          depth,
          timeMs,
          noiseCp,
        };
        worker.postMessage(msg);
      });
    },
    [],
  );

  return { runAnalyze, runPickMove };
}
