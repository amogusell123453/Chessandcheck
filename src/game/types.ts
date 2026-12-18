export type Color = 'w' | 'b';

export type GameKind = 'checkers' | 'chess';

export type RulesVariant = 'ukrainian' | 'english';

export type ChessPieceType = 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

export interface ChessCastlingRights {
  wk: boolean;
  wq: boolean;
  bk: boolean;
  bq: boolean;
}

export interface ChessMeta {
  castling: ChessCastlingRights;
  enPassant: Square | null;
}

export type BoardMode = '2d' | '3d';

export type BoardTheme = 'classic' | 'wood' | 'slate';

export type GameMode = 'ai' | 'local' | 'online' | 'analysis';

export type AppScreen = 'title' | 'playing';

export type DifficultyLevel = 'easy' | 'medium' | 'hard' | 'master';

export interface Piece {
  color: Color;
  king: boolean;
  /** Defined only for chess pieces */
  chessType?: ChessPieceType;
}

export type Board = (Piece | null)[][];

export interface Square {
  r: number;
  c: number;
}

export interface Move {
  from: Square;
  to: Square;
  /** Full path of visited squares (includes from and to) for multi-jumps */
  path: Square[];
  /** Captured piece coordinates */
  captures: Square[];
  /** Whether the moving piece becomes a king on this move (checkers) or promotes (chess) */
  promoted: boolean;
  /** Human-readable notation like c3-d4, c3×e5, Nf3, O-O, e8=Q# */
  notation: string;
  /** Chess promotion choice */
  promotion?: ChessPieceType;
  /** Chess castling side */
  isCastle?: 'k' | 'q';
  /** Chess en passant capture */
  isEnPassant?: boolean;
  /** Chess check/checkmate flags for notation & highlight */
  isCheck?: boolean;
  isCheckmate?: boolean;
}

export interface Premove {
  from: Square;
  to: Square;
  promotion?: ChessPieceType;
}

export type AnnotationColor = 'red' | 'green' | 'orange' | 'blue';

export interface ArrowAnnotation {
  from: Square;
  to: Square;
  color: AnnotationColor;
}

export interface SquareHighlight {
  square: Square;
  color: AnnotationColor;
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface EngineLine {
  score: number; // centipawns from White perspective; >=9000 means forced win/mate for W, <=-9000 for B
  mateIn?: number; // plies to win if forced win detected
  depth: number;
  pv: Move[];
}

export interface EngineAnalysis {
  score: number;
  mateIn?: number;
  depth: number;
  nodes: number;
  bestMove: Move | null;
  pv: Move[];
  lines: EngineLine[];
  timeMs: number;
}

export interface HistoryEntry {
  move: Move;
  color: Color;
  boardAfter: Board;
  turnAfter: Color;
  quietHalfMovesAfter: number;
  chessMetaAfter?: ChessMeta;
  scoreBefore?: number;
  scoreAfter?: number;
  classification?: MoveClassification;
  bestMoveBefore?: Move | null;
  evalDropWinPct?: number;
}

export type GameStatus =
  | 'active'
  | 'white_win'
  | 'black_win'
  | 'draw';

export type EndReason =
  | 'no_pieces'
  | 'no_moves'
  | 'checkmate'
  | 'stalemate'
  | 'insufficient_material'
  | 'fifty_move'
  | 'timeout'
  | 'resign'
  | 'agreement'
  | 'repetition'
  | 'quiet_draw'
  | 'abandoned';

export interface GameState {
  board: Board;
  turn: Color;
  rules: RulesVariant;
  quietHalfMoves: number;
  positionCounts: Record<string, number>;
  status: GameStatus;
  endReason?: EndReason;
  moveCount: number;
}

export interface AccuracySummary {
  white: number | null;
  black: number | null;
  counts: {
    w: Record<MoveClassification, number>;
    b: Record<MoveClassification, number>;
  };
}

export interface RoomPlayer {
  id: string;
  name: string;
  connected: boolean;
}

export interface ChatMessage {
  id: string;
  senderName: string;
  senderColor: Color | 'spectator';
  text: string;
  timestamp: number;
}

export interface PublicRoomSummary {
  id: string;
  code: string;
  hostName: string;
  gameKind: GameKind;
  rules: RulesVariant;
  timeMinutes: number; // 0 = unlimited
  incrementSec: number;
  playersCount: number;
  status: 'waiting' | 'active' | 'finished';
  createdAt: number;
}

export interface OnlineRoomSnapshot {
  id: string;
  code: string;
  isPrivate: boolean;
  gameKind: GameKind;
  rules: RulesVariant;
  timeMinutes: number;
  incrementSec: number;
  status: 'waiting' | 'active' | 'finished';
  players: {
    w: RoomPlayer | null;
    b: RoomPlayer | null;
  };
  spectatorCount: number;
  board: Board;
  turn: Color;
  chessMeta?: ChessMeta;
  gameStatus: GameStatus;
  endReason?: EndReason;
  clocks: {
    w: number; // remaining ms
    b: number; // remaining ms
  };
  lastMoveAt: number | null;
  quietHalfMoves: number;
  lastMove: Move | null;
  history: Array<{
    move: Move;
    color: Color;
    boardAfter: Board;
    turnAfter: Color;
    quietHalfMovesAfter: number;
    chessMetaAfter?: ChessMeta;
  }>;
  drawOfferBy: Color | null;
  rematchBy: Color | null;
  chat: ChatMessage[];
}

export interface BoardThemeColors {
  id: BoardTheme;
  label: string;
  light: string;
  dark: string;
  coordOnLight: string;
  coordOnDark: string;
  lastMoveLight: string;
  lastMoveDark: string;
  frame: string;
}

export const BOARD_THEMES: Record<BoardTheme, BoardThemeColors> = {
  classic: {
    id: 'classic',
    label: 'Класична',
    light: '#ebecd0',
    dark: '#739552',
    coordOnLight: '#739552',
    coordOnDark: '#ebecd0',
    lastMoveLight: '#f5f682',
    lastMoveDark: '#b9ca43',
    frame: '#495a38',
  },
  wood: {
    id: 'wood',
    label: 'Горіх',
    light: '#f0d9b5',
    dark: '#b58863',
    coordOnLight: '#b58863',
    coordOnDark: '#f0d9b5',
    lastMoveLight: '#cdd26a',
    lastMoveDark: '#aaa23a',
    frame: '#5b3f2b',
  },
  slate: {
    id: 'slate',
    label: 'Графіт',
    light: '#dde3e8',
    dark: '#5d6b78',
    coordOnLight: '#5d6b78',
    coordOnDark: '#dde3e8',
    lastMoveLight: '#f0ea8e',
    lastMoveDark: '#a8b058',
    frame: '#353e47',
  },
};

export const CLASSIFICATION_META: Record<
  MoveClassification,
  {
    symbol: string;
    label: string;
    color: string;
    textColor: string;
  }
> = {
  brilliant: {
    symbol: '!!',
    label: 'Блискучий',
    color: '#26c2a3',
    textColor: '#ffffff',
  },
  great: {
    symbol: '!',
    label: 'Чудовий',
    color: '#5b8baf',
    textColor: '#ffffff',
  },
  best: {
    symbol: '★',
    label: 'Найкращий',
    color: '#81b64c',
    textColor: '#ffffff',
  },
  good: {
    symbol: '✓',
    label: 'Хороший',
    color: '#95b776',
    textColor: '#ffffff',
  },
  inaccuracy: {
    symbol: '?!',
    label: 'Неточність',
    color: '#f7c631',
    textColor: '#1f1d1a',
  },
  mistake: {
    symbol: '?',
    label: 'Помилка',
    color: '#e58f2a',
    textColor: '#ffffff',
  },
  blunder: {
    symbol: '??',
    label: 'Груба помилка',
    color: '#eb6150',
    textColor: '#ffffff',
  },
};

export const DIFFICULTY_META: Record<
  DifficultyLevel,
  { label: string; elo: string; depth: number; timeMs: number; noiseCp: number }
> = {
  easy: { label: 'Новачок', elo: '800', depth: 2, timeMs: 120, noiseCp: 160 },
  medium: { label: 'Любитель', elo: '1250', depth: 4, timeMs: 260, noiseCp: 55 },
  hard: { label: 'Кандидат', elo: '1650', depth: 6, timeMs: 550, noiseCp: 15 },
  master: { label: 'Майстер', elo: '2050', depth: 8, timeMs: 900, noiseCp: 0 },
};

export const RULES_META: Record<RulesVariant, { label: string; short: string; desc: string }> = {
  ukrainian: {
    label: 'Українські 8×8',
    short: 'УКР',
    desc: 'Дамка літає, бити можна назад, взяття обов’язкове, перетворення під час бою.',
  },
  english: {
    label: 'Англійські 8×8',
    short: 'ENG',
    desc: 'Шашки б’ють лише вперед, дамка ходить на 1 клітинку, взяття обов’язкове.',
  },
};
