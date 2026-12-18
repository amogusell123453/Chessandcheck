import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Home } from 'lucide-react';
import {
  applyMoveToBoard,
  countPieces,
  createInitialBoard,
  evaluateGameEnd,
  findMatchingMove,
  getLegalMoves,
  oppositeColor,
  positionHash,
} from './game/rules';
import {
  applyChessMove,
  chessPositionHash,
  countChessMaterial,
  createInitialChessBoard,
  createInitialChessMeta,
  evaluateChessGameEnd,
  findKing,
  findMatchingChessMove,
  getChessLegalMoves,
  isChessPromotionMove,
  isInCheck,
} from './game/chessRules';
import { calculateAccuracy, classifyMove, evaluatePosition } from './game/engine';
import { evaluateChessPosition } from './game/chessEngine';
import {
  playCaptureSound,
  playGameEndSound,
  playGameStartSound,
  playMoveSound,
  playPremoveSound,
  playPromoteSound,
  setSoundEnabled,
} from './game/sound';
import {
  DIFFICULTY_META,
  type AppScreen,
  type Board,
  type BoardMode,
  type BoardTheme,
  type ChessMeta,
  type ChessPieceType,
  type Color,
  type DifficultyLevel,
  type EndReason,
  type EngineAnalysis,
  type GameKind,
  type GameMode,
  type GameStatus,
  type HistoryEntry,
  type Move,
  type OnlineRoomSnapshot,
  type Premove,
  type RulesVariant,
  type Square,
} from './game/types';
import { Board as BoardView } from './components/Board';
import { ChessPieceSvg } from './components/ChessPieces';
import { EvalBar } from './components/EvalBar';
import { PlayerBar } from './components/PlayerBar';
import { SidePanel, type SideTab } from './components/SidePanel';
import { TitleScreen } from './components/TitleScreen';
import { CreateLobbyModal, type CreateRoomParams } from './components/CreateLobbyModal';
import { GameOverModal } from './components/GameOverModal';
import { useEngine } from './hooks/useEngine';
import { useLobbySocket } from './hooks/useLobbySocket';

const PREFS_KEY = 'damka_prefs_v1';

interface SavedPrefs {
  playerName: string;
  boardMode: BoardMode;
  tiltDeg: number;
  boardTheme: BoardTheme;
  gameKind: GameKind;
  rules: RulesVariant;
  difficulty: DifficultyLevel;
  soundOn: boolean;
}

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SavedPrefs>;
      return {
        playerName:
          typeof p.playerName === 'string' && p.playerName.trim()
            ? p.playerName.slice(0, 24)
            : 'Гравець',
        boardMode: p.boardMode === '3d' ? '3d' : '2d',
        tiltDeg: typeof p.tiltDeg === 'number' ? Math.max(15, Math.min(44, p.tiltDeg)) : 30,
        boardTheme:
          p.boardTheme === 'wood' || p.boardTheme === 'slate' ? p.boardTheme : 'classic',
        gameKind: p.gameKind === 'chess' ? 'chess' : 'checkers',
        rules: p.rules === 'english' ? 'english' : 'ukrainian',
        difficulty:
          p.difficulty === 'easy' ||
          p.difficulty === 'medium' ||
          p.difficulty === 'hard' ||
          p.difficulty === 'master'
            ? p.difficulty
            : 'medium',
        soundOn: typeof p.soundOn === 'boolean' ? p.soundOn : true,
      };
    }
  } catch {
    // ignore storage errors
  }
  return {
    playerName: 'Гравець',
    boardMode: '2d',
    tiltDeg: 30,
    boardTheme: 'classic',
    gameKind: 'checkers',
    rules: 'ukrainian',
    difficulty: 'medium',
    soundOn: true,
  };
}

export default function App() {
  const initialPrefs = useMemo(() => loadPrefs(), []);
  const urlParams = useMemo(() => {
    try {
      const sp = new URLSearchParams(window.location.search);
      return {
        autostart: sp.get('autostart') === '1',
        game: sp.get('game') === 'chess' ? ('chess' as GameKind) : sp.get('game') === 'checkers' ? ('checkers' as GameKind) : null,
      };
    } catch {
      return { autostart: false, game: null };
    }
  }, []);

  const initialKind: GameKind = urlParams.game ?? initialPrefs.gameKind;

  const [screen, setScreen] = useState<AppScreen>(urlParams.autostart ? 'playing' : 'title');
  const [gameKind, setGameKind] = useState<GameKind>(initialKind);
  const [gameMode, setGameMode] = useState<GameMode>('ai');
  const [sideTab, setSideTab] = useState<SideTab>('game');

  // Preferences
  const [playerName, setPlayerName] = useState(initialPrefs.playerName);
  const [boardMode, setBoardMode] = useState<BoardMode>(initialPrefs.boardMode);
  const [tiltDeg, setTiltDeg] = useState(initialPrefs.tiltDeg);
  const [boardTheme, setBoardTheme] = useState<BoardTheme>(initialPrefs.boardTheme);
  const [rules, setRules] = useState<RulesVariant>(initialPrefs.rules);
  const [difficulty, setDifficulty] = useState<DifficultyLevel>(initialPrefs.difficulty);
  const [soundOn, setSoundOn] = useState(initialPrefs.soundOn);
  const [playerColor, setPlayerColor] = useState<Color>('w');
  const [flipped, setFlipped] = useState(false);

  // Local / AI / Analysis game state
  const [board, setBoard] = useState<Board>(() =>
    initialKind === 'chess' ? createInitialChessBoard() : createInitialBoard(),
  );
  const [chessMeta, setChessMeta] = useState<ChessMeta>(() => createInitialChessMeta());
  const [turn, setTurn] = useState<Color>('w');
  const [quietHalfMoves, setQuietHalfMoves] = useState(0);
  const [positionCounts, setPositionCounts] = useState<Record<string, number>>(() => {
    if (initialKind === 'chess') {
      const b = createInitialChessBoard();
      const m = createInitialChessMeta();
      return { [chessPositionHash(b, 'w', m)]: 1 };
    }
    const b = createInitialBoard();
    return { [positionHash(b, 'w')]: 1 };
  });
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [viewPly, setViewPly] = useState<number>(0);
  const [gameStatus, setGameStatus] = useState<GameStatus>('active');
  const [endReason, setEndReason] = useState<EndReason | undefined>(undefined);
  const [showGameOver, setShowGameOver] = useState(false);

  // Chess pawn promotion picker
  const [pendingPromotion, setPendingPromotion] = useState<{
    from: Square;
    to: Square;
    color: Color;
  } | null>(null);

  // Premoves ("червона така штучка")
  const [premove, setPremove] = useState<Premove | null>(null);

  // Analysis / Engine state
  const [engineEnabled, setEngineEnabled] = useState(true);
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [analysis, setAnalysis] = useState<EngineAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);
  const [aiThinking, setAiThinking] = useState(false);
  const [hoverLineMove, setHoverLineMove] = useState<Move | null>(null);
  const [hintMove, setHintMove] = useState<Move | null>(null);
  const analysisSeqRef = useRef(0);
  const aiTimerRef = useRef<number | null>(null);
  const lastEvalRef = useRef<number>(0);
  const prevOnlinePlyRef = useRef<number>(0);
  const prevRoomIdRef = useRef<string | null>(null);

  // Modals
  const [showCreateLobby, setShowCreateLobby] = useState(false);

  // Live online clock ticker
  const [clockTick, setClockTick] = useState(0);

  const { runAnalyze, runPickMove } = useEngine();

  // Save prefs
  useEffect(() => {
    setSoundEnabled(soundOn);
    try {
      const payload: SavedPrefs = {
        playerName,
        boardMode,
        tiltDeg,
        boardTheme,
        gameKind,
        rules,
        difficulty,
        soundOn,
      };
      localStorage.setItem(PREFS_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [playerName, boardMode, tiltDeg, boardTheme, gameKind, rules, difficulty, soundOn]);

  const playMoveFx = useCallback((move: Move) => {
    if (move.promoted) playPromoteSound();
    else if (move.captures.length > 0) playCaptureSound(move.captures.length >= 2);
    else playMoveSound();
  }, []);

  // Classify a newly played move in the background without blocking UI
  const classifyPlayedMove = useCallback(
    (
      plyIndex: number,
      kind: GameKind,
      boardBefore: Board,
      turnBefore: Color,
      metaBefore: ChessMeta | undefined,
      move: Move,
      boardAfter: Board,
      turnAfter: Color,
      metaAfter: ChessMeta | undefined,
      activeRules: RulesVariant,
    ) => {
      const isChess = kind === 'chess';
      Promise.all([
        runAnalyze(boardBefore, turnBefore, activeRules, {
          gameKind: kind,
          chessMeta: metaBefore,
          maxDepth: isChess ? 2 : 5,
          timeLimitMs: 220,
          multiPv: 2,
        }),
        runAnalyze(boardAfter, turnAfter, activeRules, {
          gameKind: kind,
          chessMeta: metaAfter,
          maxDepth: isChess ? 2 : 4,
          timeLimitMs: 180,
          multiPv: 1,
        }),
      ]).then(([beforeRes, afterRes]) => {
        const secondBestScore = beforeRes.lines[1]?.score;
        const { classification, evalDropWinPct } = classifyMove(
          turnBefore,
          beforeRes.score,
          afterRes.score,
          move,
          beforeRes.bestMove,
          secondBestScore,
        );
        setHistory((prev) =>
          prev.map((item, idx) =>
            idx === plyIndex
              ? {
                  ...item,
                  scoreBefore: beforeRes.score,
                  scoreAfter: afterRes.score,
                  classification,
                  bestMoveBefore: beforeRes.bestMove,
                  evalDropWinPct,
                }
              : item,
          ),
        );
      });
    },
    [runAnalyze],
  );

  // Sync incoming online room updates
  const handleOnlineRoomUpdate = useCallback(
    (room: OnlineRoomSnapshot, role: Color | 'spectator') => {
      setGameMode('online');
      setGameKind(room.gameKind);
      setScreen('playing');
      setRules(room.rules);
      if (prevRoomIdRef.current !== room.id) {
        prevRoomIdRef.current = room.id;
        setSideTab('game');
        if (role === 'b') setFlipped(true);
        else if (role === 'w') setFlipped(false);
      }

      const newLen = room.history.length;
      const prevLen = prevOnlinePlyRef.current;

      if (newLen > prevLen) {
        const latest = room.history[newLen - 1];
        playMoveFx(latest.move);
        const isChess = room.gameKind === 'chess';
        const boardBefore =
          newLen >= 2
            ? room.history[newLen - 2].boardAfter
            : isChess
              ? createInitialChessBoard()
              : createInitialBoard();
        const metaBefore =
          newLen >= 2
            ? room.history[newLen - 2].chessMetaAfter
            : isChess
              ? createInitialChessMeta()
              : undefined;

        setHistory((prev) =>
          room.history.map((item, idx) => {
            const existing = prev[idx];
            if (existing && existing.move.notation === item.move.notation) {
              return existing;
            }
            return {
              ...item,
              scoreAfter: isChess
                ? evaluateChessPosition(item.boardAfter, item.turnAfter)
                : evaluatePosition(item.boardAfter, item.turnAfter, room.rules),
            };
          }),
        );
        setViewPly(newLen);
        classifyPlayedMove(
          newLen - 1,
          room.gameKind,
          boardBefore,
          latest.color,
          metaBefore,
          latest.move,
          latest.boardAfter,
          latest.turnAfter,
          latest.chessMetaAfter,
          room.rules,
        );
      } else if (newLen < prevLen) {
        setHistory([]);
        setViewPly(0);
        setPremove(null);
        setShowGameOver(false);
        setPendingPromotion(null);
        playGameStartSound();
      } else if (prevLen === 0 && newLen === 0) {
        setHistory([]);
        setViewPly(0);
      }

      prevOnlinePlyRef.current = newLen;
      setBoard(room.board);
      if (room.chessMeta) setChessMeta(room.chessMeta);
      setTurn(room.turn);
      setQuietHalfMoves(room.quietHalfMoves);
      setGameStatus(room.gameStatus);
      setEndReason(room.endReason);
      setHintMove(null);

      if (room.status === 'finished' && room.gameStatus !== 'active') {
        setShowGameOver(true);
        const won =
          (room.gameStatus === 'white_win' && role === 'w') ||
          (room.gameStatus === 'black_win' && role === 'b');
        playGameEndSound(won);
      }
    },
    [playMoveFx, classifyPlayedMove],
  );

  const lobby = useLobbySocket({
    playerName,
    onRoomUpdate: handleOnlineRoomUpdate,
  });

  // Mirror game state to body[data-state]
  useEffect(() => {
    if (screen === 'title') {
      document.body.dataset.state = 'title';
    } else if (gameStatus !== 'active') {
      document.body.dataset.state = 'gameover';
    } else {
      document.body.dataset.state = 'playing';
    }
  }, [screen, gameStatus]);

  // Tick local display clock when online game is active & timed
  useEffect(() => {
    if (gameMode !== 'online' || !lobby.activeRoom) return;
    if (lobby.activeRoom.status !== 'active' || lobby.activeRoom.timeMinutes === 0) return;
    const id = window.setInterval(() => setClockTick((t) => t + 1), 250);
    return () => window.clearInterval(id);
  }, [gameMode, lobby.activeRoom]);

  // Execute a local move (Checkers OR Chess)
  const commitLocalMove = useCallback(
    (
      move: Move,
      currentBoard: Board,
      currentTurn: Color,
      currentMeta: ChessMeta,
      currentQuiet: number,
      currentCounts: Record<string, number>,
      currentHistory: HistoryEntry[],
    ) => {
      const movingPiece = currentBoard[move.from.r][move.from.c];
      const nextTurn = oppositeColor(currentTurn);

      let nextBoard: Board;
      let nextMeta: ChessMeta = currentMeta;
      let nextQuiet: number;
      let hash: string;
      let quickScore: number;
      let outcome: { status: GameStatus; endReason?: EndReason };

      if (gameKind === 'chess') {
        const applied = applyChessMove(currentBoard, currentMeta, move);
        nextBoard = applied.board;
        nextMeta = applied.meta;
        const isQuiet = move.captures.length === 0 && movingPiece?.chessType !== 'p';
        nextQuiet = isQuiet ? currentQuiet + 1 : 0;
        hash = chessPositionHash(nextBoard, nextTurn, nextMeta);
        quickScore = evaluateChessPosition(nextBoard, nextTurn);
        const nextCounts = { ...currentCounts, [hash]: (currentCounts[hash] ?? 0) + 1 };
        outcome = evaluateChessGameEnd(nextBoard, nextTurn, nextMeta, nextQuiet, nextCounts);
        setPositionCounts(nextCounts);
      } else {
        nextBoard = applyMoveToBoard(currentBoard, move);
        const isQuiet = move.captures.length === 0 && Boolean(movingPiece?.king);
        nextQuiet = isQuiet ? currentQuiet + 1 : 0;
        hash = positionHash(nextBoard, nextTurn);
        quickScore = evaluatePosition(nextBoard, nextTurn, rules);
        const nextCounts = { ...currentCounts, [hash]: (currentCounts[hash] ?? 0) + 1 };
        outcome = evaluateGameEnd(nextBoard, nextTurn, rules, nextQuiet, nextCounts);
        setPositionCounts(nextCounts);
      }

      const entry: HistoryEntry = {
        move,
        color: currentTurn,
        boardAfter: nextBoard,
        turnAfter: nextTurn,
        quietHalfMovesAfter: nextQuiet,
        chessMetaAfter: gameKind === 'chess' ? nextMeta : undefined,
        scoreBefore: lastEvalRef.current,
        scoreAfter: quickScore,
      };
      lastEvalRef.current = quickScore;

      const nextHistory = [...currentHistory, entry];
      setBoard(nextBoard);
      if (gameKind === 'chess') setChessMeta(nextMeta);
      setTurn(nextTurn);
      setQuietHalfMoves(nextQuiet);
      setHistory(nextHistory);
      setViewPly(nextHistory.length);
      setHintMove(null);
      setPendingPromotion(null);
      playMoveFx(move);

      if (outcome.status !== 'active') {
        setGameStatus(outcome.status);
        setEndReason(outcome.endReason);
        setPremove(null);
        setShowGameOver(true);
        const won =
          gameMode === 'ai'
            ? (outcome.status === 'white_win' && playerColor === 'w') ||
              (outcome.status === 'black_win' && playerColor === 'b')
            : outcome.status !== 'draw';
        playGameEndSound(won);
      }

      classifyPlayedMove(
        nextHistory.length - 1,
        gameKind,
        currentBoard,
        currentTurn,
        gameKind === 'chess' ? currentMeta : undefined,
        move,
        nextBoard,
        nextTurn,
        gameKind === 'chess' ? nextMeta : undefined,
        rules,
      );
    },
    [gameKind, rules, gameMode, playerColor, playMoveFx, classifyPlayedMove],
  );

  // Start / reset a local game
  const resetLocalGame = useCallback(
    (
      nextKind: GameKind = gameKind,
      nextMode: GameMode = gameMode === 'online' ? 'ai' : gameMode,
      nextRules: RulesVariant = rules,
      nextColor: Color = playerColor,
    ) => {
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      if (gameMode === 'online' && lobby.activeRoom) {
        lobby.leaveRoom();
        prevRoomIdRef.current = null;
        prevOnlinePlyRef.current = 0;
      }
      const isChess = nextKind === 'chess';
      const b = isChess ? createInitialChessBoard() : createInitialBoard();
      const m = createInitialChessMeta();
      const h = isChess ? chessPositionHash(b, 'w', m) : positionHash(b, 'w');

      setGameKind(nextKind);
      setGameMode(nextMode);
      setRules(nextRules);
      setPlayerColor(nextColor);
      setFlipped(nextMode === 'ai' ? nextColor === 'b' : false);
      setBoard(b);
      setChessMeta(m);
      setTurn('w');
      setQuietHalfMoves(0);
      setPositionCounts({ [h]: 1 });
      setHistory([]);
      setViewPly(0);
      setGameStatus('active');
      setEndReason(undefined);
      setShowGameOver(false);
      setPendingPromotion(null);
      setPremove(null);
      setHintMove(null);
      setAnalysis(null);
      setAiThinking(false);
      lastEvalRef.current = 0;
      setScreen('playing');
      playGameStartSound();
    },
    [gameKind, gameMode, rules, playerColor, lobby],
  );

  // Auto-execute queued premove when it becomes the local player's turn
  useEffect(() => {
    if (!premove || gameStatus !== 'active') return;
    const isOnline = gameMode === 'online';
    const myColor: Color | null = isOnline
      ? lobby.yourRole === 'w' || lobby.yourRole === 'b'
        ? lobby.yourRole
        : null
      : gameMode === 'ai'
        ? playerColor
        : null;

    if (!myColor || turn !== myColor) return;
    if (viewPly !== history.length) return;

    const match =
      gameKind === 'chess'
        ? findMatchingChessMove(
            getChessLegalMoves(board, turn, chessMeta, true),
            premove.from,
            premove.to,
            premove.promotion ?? 'q',
          )
        : findMatchingMove(
            getLegalMoves(board, turn, rules),
            premove.from,
            premove.to,
          );
    setPremove(null);

    if (match) {
      const timer = window.setTimeout(() => {
        if (isOnline) {
          lobby.sendMove(match.from, match.to, match.promotion);
        } else {
          commitLocalMove(
            match,
            board,
            turn,
            chessMeta,
            quietHalfMoves,
            positionCounts,
            history,
          );
        }
      }, 65);
      return () => window.clearTimeout(timer);
    }
  }, [
    turn,
    premove,
    gameStatus,
    gameMode,
    gameKind,
    lobby,
    playerColor,
    viewPly,
    history,
    board,
    chessMeta,
    rules,
    quietHalfMoves,
    positionCounts,
    commitLocalMove,
  ]);

  // AI opponent turn
  useEffect(() => {
    if (screen !== 'playing' || gameMode !== 'ai' || gameStatus !== 'active') return;
    if (turn === playerColor) return;

    setAiThinking(true);
    const diff = DIFFICULTY_META[difficulty];
    let cancelled = false;

    const thinkDelay = window.setTimeout(() => {
      runPickMove(board, turn, rules, diff.depth, diff.timeMs, diff.noiseCp, {
        gameKind,
        chessMeta: gameKind === 'chess' ? chessMeta : undefined,
      }).then(({ move }) => {
        if (cancelled) return;
        setAiThinking(false);
        if (!move) return;
        commitLocalMove(
          move,
          board,
          turn,
          chessMeta,
          quietHalfMoves,
          positionCounts,
          history,
        );
      });
    }, 340);

    aiTimerRef.current = thinkDelay;
    return () => {
      cancelled = true;
      window.clearTimeout(thinkDelay);
      setAiThinking(false);
    };
  }, [
    screen,
    gameMode,
    gameKind,
    gameStatus,
    turn,
    playerColor,
    difficulty,
    board,
    chessMeta,
    rules,
    quietHalfMoves,
    positionCounts,
    history,
    runPickMove,
    commitLocalMove,
  ]);

  // Displayed position (either live or reviewed history ply)
  const displayedBoard = useMemo(() => {
    if (viewPly === 0) {
      if (history.length > 0) {
        return gameKind === 'chess' ? createInitialChessBoard() : createInitialBoard();
      }
      return board;
    }
    return history[viewPly - 1]?.boardAfter ?? board;
  }, [viewPly, history, board, gameKind]);

  const displayedChessMeta = useMemo<ChessMeta>(() => {
    if (viewPly === 0) return createInitialChessMeta();
    return history[viewPly - 1]?.chessMetaAfter ?? chessMeta;
  }, [viewPly, history, chessMeta]);

  const displayedTurn = useMemo<Color>(() => {
    if (viewPly === 0) return 'w';
    return history[viewPly - 1]?.turnAfter ?? turn;
  }, [viewPly, history, turn]);

  const displayedLastMove = viewPly > 0 ? history[viewPly - 1]?.move ?? null : null;
  const displayedClassification =
    viewPly > 0 ? history[viewPly - 1]?.classification : undefined;

  const isLive = viewPly === history.length;

  // King-in-check highlight square for Chess
  const checkSquare = useMemo<Square | null>(() => {
    if (gameKind !== 'chess') return null;
    if (!isInCheck(displayedBoard, displayedTurn)) return null;
    return findKing(displayedBoard, displayedTurn);
  }, [gameKind, displayedBoard, displayedTurn]);

  // Background engine evaluation
  useEffect(() => {
    if (screen !== 'playing' || !engineEnabled) {
      setAnalyzing(false);
      return;
    }
    const seq = ++analysisSeqRef.current;
    setAnalyzing(true);

    const t = window.setTimeout(() => {
      runAnalyze(displayedBoard, displayedTurn, rules, {
        gameKind,
        chessMeta: gameKind === 'chess' ? displayedChessMeta : undefined,
        maxDepth: gameKind === 'chess' ? 3 : 6,
        timeLimitMs: 320,
        multiPv: 3,
      }).then((res) => {
        if (seq !== analysisSeqRef.current) return;
        setAnalysis(res);
        setAnalyzing(false);
        if (isLive) lastEvalRef.current = res.score;
      });
    }, 90);

    return () => window.clearTimeout(t);
  }, [
    screen,
    engineEnabled,
    displayedBoard,
    displayedTurn,
    displayedChessMeta,
    gameKind,
    rules,
    isLive,
    runAnalyze,
  ]);

  // Keyboard shortcuts
  useEffect(() => {
    if (screen !== 'playing') return;
    const onKey = (e: KeyboardEvent) => {
      const tag = document.activeElement?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setViewPly((p) => Math.max(0, p - 1));
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setViewPly((p) => Math.min(history.length, p + 1));
      } else if (e.key === 'Home') {
        setViewPly(0);
      } else if (e.key === 'End') {
        setViewPly(history.length);
      } else if (e.key.toLowerCase() === 'f') {
        setFlipped((f) => !f);
      } else if (e.key.toLowerCase() === 'm') {
        setSoundOn((s) => !s);
      } else if (e.key === 'Escape') {
        setShowCreateLobby(false);
        setShowGameOver(false);
        setPendingPromotion(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [screen, history.length]);

  const legalMoves = useMemo(() => {
    if (!isLive || gameStatus !== 'active') return [];
    if (gameKind === 'chess') {
      return getChessLegalMoves(board, turn, chessMeta, true);
    }
    return getLegalMoves(board, turn, rules);
  }, [isLive, gameStatus, gameKind, board, turn, chessMeta, rules]);

  const controlledColor: Color | 'both' | null = useMemo(() => {
    if (!isLive || gameStatus !== 'active') return null;
    if (gameMode === 'ai') return playerColor;
    if (gameMode === 'online') {
      if (lobby.activeRoom?.status !== 'active') return null;
      return lobby.yourRole === 'w' || lobby.yourRole === 'b' ? lobby.yourRole : null;
    }
    return 'both';
  }, [isLive, gameStatus, gameMode, playerColor, lobby.activeRoom, lobby.yourRole]);

  const executeChessMove = useCallback(
    (from: Square, to: Square, promotion?: ChessPieceType) => {
      const legal = getChessLegalMoves(board, turn, chessMeta, true);
      const match = findMatchingChessMove(legal, from, to, promotion);
      if (!match) return;
      if (gameMode === 'online') {
        lobby.sendMove(match.from, match.to, match.promotion);
      } else {
        commitLocalMove(
          match,
          board,
          turn,
          chessMeta,
          quietHalfMoves,
          positionCounts,
          history,
        );
      }
    },
    [board, turn, chessMeta, gameMode, lobby, commitLocalMove, quietHalfMoves, positionCounts, history],
  );

  const handleUserMove = useCallback(
    (from: Square, to: Square) => {
      if (!isLive || gameStatus !== 'active') return;
      if (gameKind === 'chess') {
        const legal = getChessLegalMoves(board, turn, chessMeta, true);
        const anyMatch = findMatchingChessMove(legal, from, to);
        if (!anyMatch) return;
        if (isChessPromotionMove(board, from, to)) {
          setPendingPromotion({ from, to, color: turn });
          return;
        }
        executeChessMove(from, to);
      } else {
        const legal = getLegalMoves(board, turn, rules);
        const match = findMatchingMove(legal, from, to);
        if (!match) return;
        if (gameMode === 'online') {
          lobby.sendMove(match.from, match.to);
        } else {
          commitLocalMove(
            match,
            board,
            turn,
            chessMeta,
            quietHalfMoves,
            positionCounts,
            history,
          );
        }
      }
    },
    [
      isLive,
      gameStatus,
      gameKind,
      board,
      turn,
      chessMeta,
      rules,
      gameMode,
      lobby,
      executeChessMove,
      commitLocalMove,
      quietHalfMoves,
      positionCounts,
      history,
    ],
  );

  const handleSetPremove = useCallback((pm: Premove | null) => {
    setPremove(pm);
    if (pm) playPremoveSound();
  }, []);

  const handleUndo = useCallback(() => {
    if (gameMode === 'online' || history.length === 0) return;
    const stepsBack =
      gameMode === 'ai' && turn === playerColor && history.length >= 2 ? 2 : 1;
    const nextLen = Math.max(0, history.length - stepsBack);
    const nextHistory = history.slice(0, nextLen);
    const prevState = nextLen > 0 ? nextHistory[nextLen - 1] : null;
    const nextBoard = prevState
      ? prevState.boardAfter
      : gameKind === 'chess'
        ? createInitialChessBoard()
        : createInitialBoard();
    const nextMeta =
      prevState?.chessMetaAfter ?? createInitialChessMeta();
    const nextTurn: Color = prevState ? prevState.turnAfter : 'w';
    const nextQuiet = prevState ? prevState.quietHalfMovesAfter : 0;

    setHistory(nextHistory);
    setBoard(nextBoard);
    if (gameKind === 'chess') setChessMeta(nextMeta);
    setTurn(nextTurn);
    setQuietHalfMoves(nextQuiet);
    setViewPly(nextLen);
    setGameStatus('active');
    setEndReason(undefined);
    setShowGameOver(false);
    setPendingPromotion(null);
    setPremove(null);
    setHintMove(null);
  }, [gameMode, gameKind, history, turn, playerColor]);

  const handleHint = useCallback(() => {
    runAnalyze(displayedBoard, displayedTurn, rules, {
      gameKind,
      chessMeta: gameKind === 'chess' ? displayedChessMeta : undefined,
      maxDepth: gameKind === 'chess' ? 3 : 7,
      timeLimitMs: 420,
      multiPv: 1,
    }).then((res) => {
      setAnalysis(res);
      setHintMove(res.bestMove);
    });
  }, [displayedBoard, displayedTurn, displayedChessMeta, gameKind, rules, runAnalyze]);

  const handleLeaveOnlineRoom = useCallback(() => {
    lobby.leaveRoom();
    prevRoomIdRef.current = null;
    prevOnlinePlyRef.current = 0;
    resetLocalGame(gameKind, 'ai', rules, 'w');
    setSideTab('lobby');
  }, [lobby, resetLocalGame, gameKind, rules]);

  const handleCreateLobby = useCallback(
    (params: CreateRoomParams) => {
      setPlayerName(params.name);
      setShowCreateLobby(false);
      lobby.createRoom(params);
    },
    [lobby],
  );

  // Piece counts / material & live clocks
  const checkerCounts = useMemo(
    () => (gameKind === 'checkers' ? countPieces(displayedBoard) : null),
    [gameKind, displayedBoard],
  );
  const chessCounts = useMemo(
    () => (gameKind === 'chess' ? countChessMaterial(displayedBoard) : null),
    [gameKind, displayedBoard],
  );
  const accuracy = useMemo(() => calculateAccuracy(history), [history]);

  const onlineClocks = useMemo(() => {
    void clockTick;
    const room = lobby.activeRoom;
    if (gameMode !== 'online' || !room || room.timeMinutes === 0) {
      return { w: null, b: null };
    }
    let w = room.clocks.w;
    let b = room.clocks.b;
    if (room.status === 'active' && room.lastMoveAt !== null) {
      const elapsed = Math.max(0, Date.now() - room.lastMoveAt);
      if (room.turn === 'w') w = Math.max(0, w - elapsed);
      else b = Math.max(0, b - elapsed);
    }
    return { w, b };
  }, [gameMode, lobby.activeRoom, clockTick]);

  const whiteName =
    gameMode === 'online'
      ? lobby.activeRoom?.players.w?.name ?? 'Очікування…'
      : gameMode === 'ai'
        ? playerColor === 'w'
          ? playerName
          : `ПК (${DIFFICULTY_META[difficulty].label})`
        : 'Білі';

  const blackName =
    gameMode === 'online'
      ? lobby.activeRoom?.players.b?.name ?? 'Очікування…'
      : gameMode === 'ai'
        ? playerColor === 'b'
          ? playerName
          : `ПК (${DIFFICULTY_META[difficulty].label})`
        : 'Чорні';

  const topColor: Color = flipped ? 'w' : 'b';
  const bottomColor: Color = flipped ? 'b' : 'w';

  const whiteCaptured = checkerCounts ? 12 - checkerCounts.bTotal : chessCounts?.wCaptured ?? 0;
  const blackCaptured = checkerCounts ? 12 - checkerCounts.wTotal : chessCounts?.bCaptured ?? 0;
  const materialDiff = checkerCounts?.materialDiff ?? chessCounts?.materialDiff ?? 0;

  const isActiveOnline =
    gameMode === 'online' && lobby.activeRoom?.status !== 'finished' && isLive;
  const evalScore = analysis?.score ?? lastEvalRef.current;
  const engineBestArrow = isActiveOnline
    ? null
    : hintMove ?? (engineEnabled && showBestArrow && analysis?.bestMove ? analysis.bestMove : null);

  if (screen === 'title') {
    return (
      <TitleScreen
        onlinePlayers={lobby.onlinePlayers}
        onPlayAi={(selectedKind, selectedRules) => {
          setSideTab('game');
          resetLocalGame(selectedKind, 'ai', selectedRules, playerColor);
        }}
        onOpenLobby={(selectedKind, selectedRules) => {
          setGameKind(selectedKind);
          setRules(selectedRules);
          setSideTab('lobby');
          resetLocalGame(selectedKind, 'ai', selectedRules, playerColor);
        }}
        onOpenAnalysis={(selectedKind, selectedRules) => {
          setSideTab('analysis');
          setEngineEnabled(true);
          resetLocalGame(selectedKind, 'analysis', selectedRules, 'w');
        }}
      />
    );
  }

  return (
    <div className="flex min-h-screen w-full flex-col bg-[#302e2b] text-[#f2f0ec]">
      <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2">
        <button
          type="button"
          onClick={() => setScreen('title')}
          className="flex items-center gap-2 rounded px-2 py-1 text-left transition-colors hover:bg-white/[0.06]"
          aria-label="На головний екран"
        >
          <svg viewBox="0 0 32 32" className="h-6 w-6 shrink-0" aria-hidden="true">
            <circle cx="16" cy="18" r="11" fill="#5e8736" />
            <circle cx="16" cy="14.5" r="11" fill="#81b64c" />
            <path
              d="M10.5 17L11.8 11.2L14.5 14L16 9.5L17.5 14L20.2 11.2L21.5 17H10.5Z"
              fill="#f2f0ec"
            />
          </svg>
          <span className="font-display text-lg font-extrabold tracking-tight text-[#f2f0ec]">
            Дамка
          </span>
        </button>

        <div className="flex items-center gap-3 text-xs text-[#9c9993]">
          {premove && (
            <span className="font-semibold text-[#eb6150]">
              Премув активний (ПКМ — скасувати)
            </span>
          )}
          <button
            type="button"
            onClick={() => setScreen('title')}
            className="flex items-center gap-1.5 rounded px-2.5 py-1.5 text-xs font-medium text-[#bab7b1] hover:bg-white/[0.06] hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Меню</span>
          </button>
        </div>
      </div>

      <main className="mx-auto flex w-full max-w-[1220px] flex-1 flex-col items-center justify-center gap-4 px-3 py-3 lg:flex-row lg:items-start lg:justify-center lg:gap-6 lg:px-6 lg:py-4">
        <section
          className="flex w-full max-w-[660px] flex-col"
          aria-label="Ігрова дошка"
        >
          <PlayerBar
            name={topColor === 'w' ? whiteName : blackName}
            subtitle={
              gameMode === 'ai' && topColor !== playerColor
                ? `~${DIFFICULTY_META[difficulty].elo}`
                : undefined
            }
            color={topColor}
            capturedCount={topColor === 'w' ? whiteCaptured : blackCaptured}
            materialLead={
              topColor === 'w'
                ? Math.max(0, materialDiff)
                : Math.max(0, -materialDiff)
            }
            clockMs={topColor === 'w' ? onlineClocks.w : onlineClocks.b}
            isTurn={isLive && gameStatus === 'active' && turn === topColor}
            isThinking={aiThinking && topColor !== playerColor && gameMode === 'ai'}
            connected={
              gameMode === 'online'
                ? lobby.activeRoom?.players[topColor]
                  ? lobby.activeRoom.players[topColor]!.connected
                  : true
                : true
            }
          />

          <div
            className={`flex items-stretch ${
              boardMode === '3d' ? 'gap-3 sm:gap-4' : 'gap-2 sm:gap-2.5'
            }`}
          >
            {engineEnabled && !isActiveOnline && (
              <div className="flex shrink-0 self-stretch py-[2px]">
                <EvalBar
                  score={evalScore}
                  mateIn={analysis?.mateIn}
                  flipped={flipped}
                />
              </div>
            )}

            <div className="min-w-0 flex-1">
              <BoardView
                board={displayedBoard}
                gameKind={gameKind}
                rules={rules}
                mode={boardMode}
                tiltDeg={tiltDeg}
                theme={boardTheme}
                flipped={flipped}
                controlledColor={controlledColor}
                turn={displayedTurn}
                interactive={isLive && gameStatus === 'active'}
                legalMoves={legalMoves}
                lastMove={displayedLastMove}
                checkSquare={checkSquare}
                lastClassification={displayedClassification}
                premove={premove}
                engineBestMove={engineBestArrow}
                previewMove={hoverLineMove}
                onMove={handleUserMove}
                onSetPremove={handleSetPremove}
              />
            </div>
          </div>

          <PlayerBar
            name={bottomColor === 'w' ? whiteName : blackName}
            subtitle={
              gameMode === 'ai' && bottomColor !== playerColor
                ? `~${DIFFICULTY_META[difficulty].elo}`
                : undefined
            }
            color={bottomColor}
            capturedCount={bottomColor === 'w' ? whiteCaptured : blackCaptured}
            materialLead={
              bottomColor === 'w'
                ? Math.max(0, materialDiff)
                : Math.max(0, -materialDiff)
            }
            clockMs={bottomColor === 'w' ? onlineClocks.w : onlineClocks.b}
            isTurn={isLive && gameStatus === 'active' && turn === bottomColor}
            isThinking={aiThinking && bottomColor !== playerColor && gameMode === 'ai'}
            connected={
              gameMode === 'online'
                ? lobby.activeRoom?.players[bottomColor]
                  ? lobby.activeRoom.players[bottomColor]!.connected
                  : true
                : true
            }
          />
        </section>

        <SidePanel
          activeTab={sideTab}
          onChangeTab={setSideTab}
          gameKind={gameKind}
          onChangeGameKind={(kind) => {
            setGameKind(kind);
            if (gameMode !== 'online') resetLocalGame(kind, gameMode, rules, playerColor);
          }}
          gameMode={gameMode}
          rules={rules}
          onChangeRules={(r) => {
            setRules(r);
            if (gameMode !== 'online') resetLocalGame('checkers', gameMode, r, playerColor);
          }}
          difficulty={difficulty}
          onChangeDifficulty={setDifficulty}
          playerColor={playerColor}
          onChangePlayerColor={(c) => {
            setPlayerColor(c);
            if (gameMode === 'ai') resetLocalGame(gameKind, 'ai', rules, c);
          }}
          boardMode={boardMode}
          onChangeBoardMode={setBoardMode}
          tiltDeg={tiltDeg}
          onChangeTiltDeg={setTiltDeg}
          boardTheme={boardTheme}
          onChangeBoardTheme={setBoardTheme}
          soundOn={soundOn}
          onToggleSound={() => setSoundOn((s) => !s)}
          onFlipBoard={() => setFlipped((f) => !f)}
          history={history}
          activePly={viewPly}
          onSelectPly={setViewPly}
          engineEnabled={engineEnabled}
          onToggleEngine={() => setEngineEnabled((v) => !v)}
          showBestArrow={showBestArrow}
          onToggleBestArrow={() => setShowBestArrow((v) => !v)}
          analysis={analysis}
          analyzing={analyzing}
          onHoverLineMove={setHoverLineMove}
          onNewGame={() => resetLocalGame(gameKind, 'ai', rules, playerColor)}
          onStartLocal={() => resetLocalGame(gameKind, 'local', rules, 'w')}
          onStartAnalysis={() => {
            setEngineEnabled(true);
            resetLocalGame(gameKind, 'analysis', rules, 'w');
          }}
          onUndo={handleUndo}
          canUndo={gameMode !== 'online' && history.length > 0}
          onHint={handleHint}
          wsConnected={lobby.connected}
          onlinePlayers={lobby.onlinePlayers}
          playerName={playerName}
          onChangePlayerName={setPlayerName}
          publicRooms={lobby.publicRooms}
          lobbyError={lobby.lobbyError}
          onRefreshLobby={lobby.refreshLobby}
          onOpenCreateLobby={() => setShowCreateLobby(true)}
          onJoinByCode={(code) => {
            lobby.joinRoomByCode(code);
          }}
          onJoinRoom={(id) => {
            lobby.joinRoomById(id);
          }}
          onlineRoom={lobby.activeRoom}
          onlineRole={lobby.yourRole}
          onLeaveRoom={handleLeaveOnlineRoom}
          onResign={lobby.resign}
          onOfferDraw={lobby.offerDraw}
          onDeclineDraw={lobby.declineDraw}
          onSendChat={lobby.sendChat}
        />
      </main>

      {/* Chess Pawn Promotion Picker */}
      {pendingPromotion && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Перетворення пішака"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPendingPromotion(null);
          }}
        >
          <div className="rounded-lg border border-white/15 bg-[#262421] p-5 shadow-2xl">
            <h2 className="mb-3 text-center font-display text-base font-bold text-[#f2f0ec]">
              Оберіть фігуру
            </h2>
            <div className="grid grid-cols-4 gap-2">
              {(['q', 'r', 'b', 'n'] as ChessPieceType[]).map((pieceType) => (
                <button
                  key={pieceType}
                  type="button"
                  aria-label={`Перетворити на ${pieceType}`}
                  onClick={() => {
                    executeChessMove(pendingPromotion.from, pendingPromotion.to, pieceType);
                    setPendingPromotion(null);
                  }}
                  className="flex h-16 w-16 items-center justify-center rounded-md bg-[#36332f] transition-colors hover:bg-[#81b64c]"
                >
                  <ChessPieceSvg
                    type={pieceType}
                    color={pendingPromotion.color}
                    className="h-12 w-12"
                  />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {showCreateLobby && (
        <CreateLobbyModal
          defaultName={playerName}
          defaultGameKind={gameKind}
          defaultRules={rules}
          onClose={() => setShowCreateLobby(false)}
          onCreate={handleCreateLobby}
        />
      )}

      {showGameOver && gameStatus !== 'active' && (
        <GameOverModal
          status={gameStatus}
          endReason={endReason}
          whiteName={whiteName}
          blackName={blackName}
          accuracy={accuracy}
          isOnline={gameMode === 'online'}
          rematchPending={
            gameMode === 'online' &&
            Boolean(
              lobby.activeRoom?.rematchBy && lobby.activeRoom.rematchBy === lobby.yourRole,
            )
          }
          opponentRematch={
            gameMode === 'online' &&
            Boolean(
              lobby.activeRoom?.rematchBy && lobby.activeRoom.rematchBy !== lobby.yourRole,
            )
          }
          onReview={() => {
            setShowGameOver(false);
            setEngineEnabled(true);
            setViewPly(history.length);
          }}
          onNewGame={() => {
            if (gameMode === 'online') {
              lobby.requestRematch();
            } else {
              resetLocalGame(gameKind, gameMode, rules, playerColor);
            }
          }}
          onClose={() => setShowGameOver(false)}
        />
      )}
    </div>
  );
}
