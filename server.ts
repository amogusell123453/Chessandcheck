import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';
import {
  applyMoveToBoard,
  createInitialBoard,
  evaluateGameEnd,
  findMatchingMove,
  getLegalMoves,
  oppositeColor,
  positionHash,
} from './src/game/rules';
import {
  applyChessMove,
  chessPositionHash,
  createInitialChessBoard,
  createInitialChessMeta,
  evaluateChessGameEnd,
  findMatchingChessMove,
  getChessLegalMoves,
} from './src/game/chessRules';
import type {
  Board,
  ChatMessage,
  ChessMeta,
  ChessPieceType,
  Color,
  EndReason,
  GameKind,
  GameStatus,
  Move,
  OnlineRoomSnapshot,
  PublicRoomSummary,
  RulesVariant,
  Square,
} from './src/game/types';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

interface RoomHistoryItem {
  move: Move;
  color: Color;
  boardAfter: Board;
  turnAfter: Color;
  quietHalfMovesAfter: number;
  chessMetaAfter?: ChessMeta;
}

interface RoomPlayerInternal {
  token: string;
  id: string;
  name: string;
  connected: boolean;
  lastSeen: number;
}

interface ServerRoom {
  id: string;
  code: string;
  isPrivate: boolean;
  gameKind: GameKind;
  rules: RulesVariant;
  timeMinutes: number;
  incrementSec: number;
  status: 'waiting' | 'active' | 'finished';
  players: {
    w: RoomPlayerInternal | null;
    b: RoomPlayerInternal | null;
  };
  spectatorCount: number;
  board: Board;
  turn: Color;
  chessMeta?: ChessMeta;
  gameStatus: GameStatus;
  endReason?: EndReason;
  clocks: { w: number; b: number };
  lastMoveAt: number | null;
  quietHalfMoves: number;
  positionCounts: Record<string, number>;
  lastMove: Move | null;
  history: RoomHistoryItem[];
  drawOfferBy: Color | null;
  rematchBy: Color | null;
  chat: ChatMessage[];
  createdAt: number;
  updatedAt: number;
}

interface ClientSession {
  ws: WebSocket;
  token: string;
  name: string;
  roomId: string | null;
  role: Color | 'spectator' | null;
  lastChatAt: number;
}

const rooms = new Map<string, ServerRoom>();
const clients = new Set<ClientSession>();

function generateCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[crypto.randomInt(0, chars.length)];
  }
  return code;
}

function sanitizeName(raw: unknown, fallback = 'Гравець'): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/\s+/g, ' ').trim().slice(0, 24);
  return cleaned.length > 0 ? cleaned : fallback;
}

function sanitizeChat(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\s+/g, ' ').trim().slice(0, 240);
}

function toPublicSummary(room: ServerRoom): PublicRoomSummary {
  const host = room.players.w ?? room.players.b;
  const playersCount = (room.players.w ? 1 : 0) + (room.players.b ? 1 : 0);
  return {
    id: room.id,
    code: room.code,
    hostName: host?.name ?? 'Гравець',
    gameKind: room.gameKind,
    rules: room.rules,
    timeMinutes: room.timeMinutes,
    incrementSec: room.incrementSec,
    playersCount,
    status: room.status,
    createdAt: room.createdAt,
  };
}

function getLiveClocks(room: ServerRoom, now = Date.now()): { w: number; b: number } {
  const clocks = { w: room.clocks.w, b: room.clocks.b };
  if (
    room.status === 'active' &&
    room.timeMinutes > 0 &&
    room.lastMoveAt !== null
  ) {
    const elapsed = Math.max(0, now - room.lastMoveAt);
    clocks[room.turn] = Math.max(0, clocks[room.turn] - elapsed);
  }
  return clocks;
}

function toSnapshot(room: ServerRoom): OnlineRoomSnapshot {
  return {
    id: room.id,
    code: room.code,
    isPrivate: room.isPrivate,
    gameKind: room.gameKind,
    rules: room.rules,
    timeMinutes: room.timeMinutes,
    incrementSec: room.incrementSec,
    status: room.status,
    players: {
      w: room.players.w
        ? {
            id: room.players.w.id,
            name: room.players.w.name,
            connected: room.players.w.connected,
          }
        : null,
      b: room.players.b
        ? {
            id: room.players.b.id,
            name: room.players.b.name,
            connected: room.players.b.connected,
          }
        : null,
    },
    spectatorCount: room.spectatorCount,
    board: room.board,
    turn: room.turn,
    chessMeta: room.chessMeta,
    gameStatus: room.gameStatus,
    endReason: room.endReason,
    clocks: getLiveClocks(room),
    lastMoveAt: room.lastMoveAt,
    quietHalfMoves: room.quietHalfMoves,
    lastMove: room.lastMove,
    history: room.history,
    drawOfferBy: room.drawOfferBy,
    rematchBy: room.rematchBy,
    chat: room.chat.slice(-60),
  };
}

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getPublicLobbyList(): PublicRoomSummary[] {
  return Array.from(rooms.values())
    .filter((r) => !r.isPrivate && r.status !== 'finished')
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, 40)
    .map(toPublicSummary);
}

function broadcastLobbyList(): void {
  const list = getPublicLobbyList();
  const onlinePlayers = clients.size;
  const payload = JSON.stringify({ type: 'lobby:list', rooms: list, onlinePlayers });
  for (const c of clients) {
    if (c.ws.readyState === WebSocket.OPEN) {
      c.ws.send(payload);
    }
  }
}

function broadcastRoom(room: ServerRoom): void {
  const snapshot = toSnapshot(room);
  for (const c of clients) {
    if (c.roomId === room.id && c.ws.readyState === WebSocket.OPEN) {
      sendJson(c.ws, {
        type: 'room:state',
        room: snapshot,
        yourRole: c.role ?? 'spectator',
      });
    }
  }
}

function countRoomSpectators(roomId: string): number {
  let count = 0;
  for (const c of clients) {
    if (c.roomId === roomId && c.role === 'spectator' && c.ws.readyState === WebSocket.OPEN) {
      count++;
    }
  }
  return count;
}

function resetRoomForRematch(room: ServerRoom): void {
  const isChess = room.gameKind === 'chess';
  const board = isChess ? createInitialChessBoard() : createInitialBoard();
  const chessMeta = isChess ? createInitialChessMeta() : undefined;
  const hash = isChess
    ? chessPositionHash(board, 'w', chessMeta!)
    : positionHash(board, 'w');
  // Swap colors on rematch
  const oldW = room.players.w;
  const oldB = room.players.b;
  room.players.w = oldB;
  room.players.b = oldW;
  room.board = board;
  room.chessMeta = chessMeta;
  room.turn = 'w';
  room.gameStatus = 'active';
  room.endReason = undefined;
  room.status = 'active';
  const baseMs = room.timeMinutes > 0 ? room.timeMinutes * 60_000 : 0;
  room.clocks = { w: baseMs, b: baseMs };
  room.lastMoveAt = Date.now();
  room.quietHalfMoves = 0;
  room.positionCounts = { [hash]: 1 };
  room.lastMove = null;
  room.history = [];
  room.drawOfferBy = null;
  room.rematchBy = null;
  room.updatedAt = Date.now();

  // Reassign client roles in this room
  for (const c of clients) {
    if (c.roomId !== room.id) continue;
    if (room.players.w?.token === c.token) c.role = 'w';
    else if (room.players.b?.token === c.token) c.role = 'b';
    else c.role = 'spectator';
  }
}

function isSquare(v: unknown): v is Square {
  return (
    typeof v === 'object' &&
    v !== null &&
    typeof (v as Square).r === 'number' &&
    typeof (v as Square).c === 'number' &&
    Number.isInteger((v as Square).r) &&
    Number.isInteger((v as Square).c) &&
    (v as Square).r >= 0 &&
    (v as Square).r < 8 &&
    (v as Square).c >= 0 &&
    (v as Square).c < 8
  );
}

// Tick active timed rooms every 1 second for server-authoritative flag fall
setInterval(() => {
  const now = Date.now();
  for (const [id, room] of rooms.entries()) {
    if (room.status === 'active' && room.timeMinutes > 0 && room.lastMoveAt !== null) {
      const elapsed = now - room.lastMoveAt;
      if (room.clocks[room.turn] - elapsed <= 0) {
        room.clocks[room.turn] = 0;
        room.status = 'finished';
        room.gameStatus = room.turn === 'w' ? 'black_win' : 'white_win';
        room.endReason = 'timeout';
        room.lastMoveAt = null;
        room.updatedAt = now;
        broadcastRoom(room);
        broadcastLobbyList();
      }
    }

    // Cleanup stale rooms after 2 hours
    if (now - room.updatedAt > 2 * 60 * 60 * 1000) {
      const anyoneConnected =
        Boolean(room.players.w?.connected) || Boolean(room.players.b?.connected);
      if (!anyoneConnected) {
        rooms.delete(id);
      }
    }
  }
}, 1000);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json({ limit: '64kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, clients: clients.size });
  });

  app.get('/api/rooms', (_req, res) => {
    res.json({ rooms: getPublicLobbyList(), onlinePlayers: clients.size });
  });

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({
    server: httpServer,
    path: '/ws',
    maxPayload: 16 * 1024,
  });

  wss.on('connection', (ws) => {
    const session: ClientSession = {
      ws,
      token: crypto.randomUUID(),
      name: 'Гравець',
      roomId: null,
      role: null,
      lastChatAt: 0,
    };
    clients.add(session);

    sendJson(ws, {
      type: 'session:init',
      token: session.token,
      rooms: getPublicLobbyList(),
      onlinePlayers: clients.size,
    });
    broadcastLobbyList();

    ws.on('message', (raw) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(raw)) as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'session:hello') {
        if (typeof msg.token === 'string' && /^[a-zA-Z0-9-]{8,64}$/.test(msg.token)) {
          session.token = msg.token;
        }
        session.name = sanitizeName(msg.name, 'Гравець');
        sendJson(ws, {
          type: 'lobby:list',
          rooms: getPublicLobbyList(),
          onlinePlayers: clients.size,
        });
        return;
      }

      if (type === 'lobby:request') {
        sendJson(ws, {
          type: 'lobby:list',
          rooms: getPublicLobbyList(),
          onlinePlayers: clients.size,
        });
        return;
      }

      if (type === 'room:create') {
        const gameKind: GameKind = msg.gameKind === 'chess' ? 'chess' : 'checkers';
        const rules: RulesVariant = msg.rules === 'english' ? 'english' : 'ukrainian';
        const allowedTimes = [0, 1, 3, 5, 10, 15];
        const timeMinutes =
          typeof msg.timeMinutes === 'number' && allowedTimes.includes(msg.timeMinutes)
            ? msg.timeMinutes
            : 5;
        const allowedInc = [0, 1, 2, 3, 5];
        const incrementSec =
          typeof msg.incrementSec === 'number' && allowedInc.includes(msg.incrementSec)
            ? msg.incrementSec
            : 2;
        const isPrivate = Boolean(msg.isPrivate);
        const preferred =
          msg.color === 'w' || msg.color === 'b' ? msg.color : Math.random() < 0.5 ? 'w' : 'b';
        const hostName = sanitizeName(msg.name, session.name);
        session.name = hostName;

        // Leave previous room cleanly if any
        if (session.roomId) {
          const prev = rooms.get(session.roomId);
          if (prev) {
            if (prev.players.w?.token === session.token) prev.players.w.connected = false;
            if (prev.players.b?.token === session.token) prev.players.b.connected = false;
            session.roomId = null;
            session.role = null;
            prev.spectatorCount = countRoomSpectators(prev.id);
            broadcastRoom(prev);
          }
        }

        let code = generateCode();
        while (Array.from(rooms.values()).some((r) => r.code === code)) {
          code = generateCode();
        }

        const id = crypto.randomUUID();
        const isChess = gameKind === 'chess';
        const board = isChess ? createInitialChessBoard() : createInitialBoard();
        const chessMeta = isChess ? createInitialChessMeta() : undefined;
        const hash = isChess
          ? chessPositionHash(board, 'w', chessMeta!)
          : positionHash(board, 'w');
        const baseMs = timeMinutes > 0 ? timeMinutes * 60_000 : 0;
        const hostPlayer: RoomPlayerInternal = {
          token: session.token,
          id: crypto.randomUUID().slice(0, 8),
          name: hostName,
          connected: true,
          lastSeen: Date.now(),
        };

        const room: ServerRoom = {
          id,
          code,
          isPrivate,
          gameKind,
          rules,
          timeMinutes,
          incrementSec,
          status: 'waiting',
          players: {
            w: preferred === 'w' ? hostPlayer : null,
            b: preferred === 'b' ? hostPlayer : null,
          },
          spectatorCount: 0,
          board,
          turn: 'w',
          chessMeta,
          gameStatus: 'active',
          clocks: { w: baseMs, b: baseMs },
          lastMoveAt: null,
          quietHalfMoves: 0,
          positionCounts: { [hash]: 1 },
          lastMove: null,
          history: [],
          drawOfferBy: null,
          rematchBy: null,
          chat: [],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };

        rooms.set(id, room);
        session.roomId = id;
        session.role = preferred;

        sendJson(ws, {
          type: 'room:state',
          room: toSnapshot(room),
          yourRole: preferred,
        });
        broadcastLobbyList();
        return;
      }

      if (type === 'room:join') {
        const query = typeof msg.code === 'string' ? msg.code.trim().toUpperCase() : '';
        const roomIdParam = typeof msg.roomId === 'string' ? msg.roomId.trim() : '';
        const joinName = sanitizeName(msg.name, session.name);
        session.name = joinName;

        const room = roomIdParam
          ? rooms.get(roomIdParam)
          : Array.from(rooms.values()).find((r) => r.code === query);

        if (!room) {
          sendJson(ws, { type: 'room:error', message: 'Кімнату не знайдено' });
          return;
        }

        // Leave previous room
        if (session.roomId && session.roomId !== room.id) {
          const prev = rooms.get(session.roomId);
          if (prev) {
            if (prev.players.w?.token === session.token) prev.players.w.connected = false;
            if (prev.players.b?.token === session.token) prev.players.b.connected = false;
            session.roomId = null;
            session.role = null;
            prev.spectatorCount = countRoomSpectators(prev.id);
            broadcastRoom(prev);
          }
        }

        let role: Color | 'spectator' = 'spectator';

        if (room.players.w?.token === session.token) {
          room.players.w.connected = true;
          room.players.w.name = joinName;
          role = 'w';
        } else if (room.players.b?.token === session.token) {
          room.players.b.connected = true;
          room.players.b.name = joinName;
          role = 'b';
        } else if (!room.players.w) {
          room.players.w = {
            token: session.token,
            id: crypto.randomUUID().slice(0, 8),
            name: joinName,
            connected: true,
            lastSeen: Date.now(),
          };
          role = 'w';
        } else if (!room.players.b) {
          room.players.b = {
            token: session.token,
            id: crypto.randomUUID().slice(0, 8),
            name: joinName,
            connected: true,
            lastSeen: Date.now(),
          };
          role = 'b';
        }

        session.roomId = room.id;
        session.role = role;

        if (room.status === 'waiting' && room.players.w && room.players.b) {
          room.status = 'active';
          room.lastMoveAt = Date.now();
        }
        room.spectatorCount = countRoomSpectators(room.id);
        room.updatedAt = Date.now();

        broadcastRoom(room);
        broadcastLobbyList();
        return;
      }

      if (type === 'room:leave') {
        if (!session.roomId) return;
        const room = rooms.get(session.roomId);
        session.roomId = null;
        session.role = null;
        if (room) {
          if (room.players.w?.token === session.token) room.players.w.connected = false;
          if (room.players.b?.token === session.token) room.players.b.connected = false;
          room.spectatorCount = countRoomSpectators(room.id);
          // Delete empty waiting room immediately
          if (
            room.status === 'waiting' &&
            !room.players.w?.connected &&
            !room.players.b?.connected
          ) {
            rooms.delete(room.id);
          } else {
            broadcastRoom(room);
          }
          broadcastLobbyList();
        }
        return;
      }

      // All subsequent messages require active room membership
      if (!session.roomId) return;
      const room = rooms.get(session.roomId);
      if (!room) return;

      if (type === 'game:move') {
        if (room.status !== 'active' || session.role !== room.turn) return;
        if (!isSquare(msg.from) || !isSquare(msg.to)) return;

        const isChess = room.gameKind === 'chess' && room.chessMeta;
        const allowedPromo: ChessPieceType[] = ['q', 'r', 'b', 'n'];
        const promotion =
          typeof msg.promotion === 'string' && allowedPromo.includes(msg.promotion as ChessPieceType)
            ? (msg.promotion as ChessPieceType)
            : undefined;

        const move = isChess
          ? findMatchingChessMove(
              getChessLegalMoves(room.board, room.turn, room.chessMeta!, true),
              msg.from,
              msg.to,
              promotion,
            )
          : findMatchingMove(
              getLegalMoves(room.board, room.turn, room.rules),
              msg.from,
              msg.to,
            );

        if (!move) {
          sendJson(ws, {
            type: 'room:state',
            room: toSnapshot(room),
            yourRole: session.role,
          });
          return;
        }

        const now = Date.now();
        if (room.timeMinutes > 0 && room.lastMoveAt !== null) {
          const elapsed = Math.max(0, now - room.lastMoveAt);
          const remaining = room.clocks[room.turn] - elapsed;
          if (remaining <= 0) {
            room.clocks[room.turn] = 0;
            room.status = 'finished';
            room.gameStatus = room.turn === 'w' ? 'black_win' : 'white_win';
            room.endReason = 'timeout';
            room.lastMoveAt = null;
            broadcastRoom(room);
            broadcastLobbyList();
            return;
          }
          room.clocks[room.turn] = remaining + room.incrementSec * 1000;
        }

        const movingPiece = room.board[move.from.r][move.from.c];
        const nextTurn = oppositeColor(room.turn);

        if (isChess) {
          const applied = applyChessMove(room.board, room.chessMeta!, move);
          const isQuiet = move.captures.length === 0 && movingPiece?.chessType !== 'p';
          const nextQuiet = isQuiet ? room.quietHalfMoves + 1 : 0;
          const hash = chessPositionHash(applied.board, nextTurn, applied.meta);
          room.positionCounts[hash] = (room.positionCounts[hash] ?? 0) + 1;

          room.history.push({
            move,
            color: room.turn,
            boardAfter: applied.board,
            turnAfter: nextTurn,
            quietHalfMovesAfter: nextQuiet,
            chessMetaAfter: applied.meta,
          });

          room.board = applied.board;
          room.chessMeta = applied.meta;
          room.turn = nextTurn;
          room.quietHalfMoves = nextQuiet;
          room.lastMove = move;
          room.lastMoveAt = now;
          room.drawOfferBy = null;
          room.updatedAt = now;

          const outcome = evaluateChessGameEnd(
            applied.board,
            nextTurn,
            applied.meta,
            nextQuiet,
            room.positionCounts,
          );
          if (outcome.status !== 'active') {
            room.status = 'finished';
            room.gameStatus = outcome.status;
            room.endReason = outcome.endReason;
            room.lastMoveAt = null;
            broadcastLobbyList();
          }
        } else {
          const nextBoard = applyMoveToBoard(room.board, move);
          const isQuiet = move.captures.length === 0 && Boolean(movingPiece?.king);
          const nextQuiet = isQuiet ? room.quietHalfMoves + 1 : 0;
          const hash = positionHash(nextBoard, nextTurn);
          room.positionCounts[hash] = (room.positionCounts[hash] ?? 0) + 1;

          room.history.push({
            move,
            color: room.turn,
            boardAfter: nextBoard,
            turnAfter: nextTurn,
            quietHalfMovesAfter: nextQuiet,
          });

          room.board = nextBoard;
          room.turn = nextTurn;
          room.quietHalfMoves = nextQuiet;
          room.lastMove = move;
          room.lastMoveAt = now;
          room.drawOfferBy = null;
          room.updatedAt = now;

          const outcome = evaluateGameEnd(
            nextBoard,
            nextTurn,
            room.rules,
            nextQuiet,
            room.positionCounts,
          );
          if (outcome.status !== 'active') {
            room.status = 'finished';
            room.gameStatus = outcome.status;
            room.endReason = outcome.endReason;
            room.lastMoveAt = null;
            broadcastLobbyList();
          }
        }

        broadcastRoom(room);
        return;
      }

      if (type === 'game:resign') {
        if (room.status !== 'active' || (session.role !== 'w' && session.role !== 'b')) return;
        room.status = 'finished';
        room.gameStatus = session.role === 'w' ? 'black_win' : 'white_win';
        room.endReason = 'resign';
        room.lastMoveAt = null;
        room.drawOfferBy = null;
        room.updatedAt = Date.now();
        broadcastRoom(room);
        broadcastLobbyList();
        return;
      }

      if (type === 'game:drawOffer') {
        if (room.status !== 'active' || (session.role !== 'w' && session.role !== 'b')) return;
        if (room.drawOfferBy && room.drawOfferBy !== session.role) {
          // Mutual agreement!
          room.status = 'finished';
          room.gameStatus = 'draw';
          room.endReason = 'agreement';
          room.lastMoveAt = null;
          room.drawOfferBy = null;
          broadcastLobbyList();
        } else {
          room.drawOfferBy = session.role;
        }
        room.updatedAt = Date.now();
        broadcastRoom(room);
        return;
      }

      if (type === 'game:drawDecline') {
        if (room.drawOfferBy && room.drawOfferBy !== session.role) {
          room.drawOfferBy = null;
          broadcastRoom(room);
        }
        return;
      }

      if (type === 'game:rematch') {
        if (room.status !== 'finished' || (session.role !== 'w' && session.role !== 'b')) return;
        if (room.rematchBy && room.rematchBy !== session.role) {
          resetRoomForRematch(room);
          broadcastLobbyList();
        } else {
          room.rematchBy = session.role;
        }
        room.updatedAt = Date.now();
        broadcastRoom(room);
        return;
      }

      if (type === 'room:chat') {
        const now = Date.now();
        if (now - session.lastChatAt < 350) return;
        const text = sanitizeChat(msg.text);
        if (!text) return;
        session.lastChatAt = now;
        room.chat.push({
          id: crypto.randomUUID().slice(0, 8),
          senderName: session.name,
          senderColor: session.role ?? 'spectator',
          text,
          timestamp: now,
        });
        if (room.chat.length > 80) room.chat = room.chat.slice(-80);
        room.updatedAt = now;
        broadcastRoom(room);
        return;
      }
    });

    ws.on('close', () => {
      clients.delete(session);
      if (session.roomId) {
        const room = rooms.get(session.roomId);
        if (room) {
          if (room.players.w?.token === session.token) room.players.w.connected = false;
          if (room.players.b?.token === session.token) room.players.b.connected = false;
          room.spectatorCount = countRoomSpectators(room.id);
          if (
            room.status === 'waiting' &&
            !room.players.w?.connected &&
            !room.players.b?.connected
          ) {
            rooms.delete(room.id);
          } else {
            broadcastRoom(room);
          }
        }
      }
      broadcastLobbyList();
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Damka server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
