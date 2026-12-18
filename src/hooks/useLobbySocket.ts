import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ChessPieceType,
  Color,
  OnlineRoomSnapshot,
  PublicRoomSummary,
  Square,
} from '../game/types';
import type { CreateRoomParams } from '../components/CreateLobbyModal';

const SESSION_TOKEN_KEY = 'damka_session_token';

interface UseLobbySocketOptions {
  playerName: string;
  onRoomUpdate?: (room: OnlineRoomSnapshot, role: Color | 'spectator') => void;
}

export function useLobbySocket({ playerName, onRoomUpdate }: UseLobbySocketOptions) {
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);
  const mountedRef = useRef(true);
  const onRoomUpdateRef = useRef(onRoomUpdate);
  onRoomUpdateRef.current = onRoomUpdate;
  const playerNameRef = useRef(playerName);
  playerNameRef.current = playerName;

  const [connected, setConnected] = useState(false);
  const [onlinePlayers, setOnlinePlayers] = useState(0);
  const [publicRooms, setPublicRooms] = useState<PublicRoomSummary[]>([]);
  const [lobbyError, setLobbyError] = useState('');
  const [activeRoom, setActiveRoom] = useState<OnlineRoomSnapshot | null>(null);
  const [yourRole, setYourRole] = useState<Color | 'spectator' | null>(null);

  const send = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    function connect() {
      if (!mountedRef.current) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${proto}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      wsRef.current = ws;

      ws.onopen = () => {
        if (!mountedRef.current) return;
        setConnected(true);
        let storedToken: string | null = null;
        try {
          storedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
        } catch {
          storedToken = null;
        }
        ws.send(
          JSON.stringify({
            type: 'session:hello',
            token: storedToken ?? undefined,
            name: playerNameRef.current,
          }),
        );
      };

      ws.onmessage = (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(String(event.data)) as Record<string, unknown>;
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'session:init') {
          if (typeof msg.token === 'string') {
            try {
              const existing = sessionStorage.getItem(SESSION_TOKEN_KEY);
              if (!existing) {
                sessionStorage.setItem(SESSION_TOKEN_KEY, msg.token);
              }
            } catch {
              // ignore storage restrictions
            }
          }
          if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
          if (typeof msg.onlinePlayers === 'number') setOnlinePlayers(msg.onlinePlayers);
        } else if (type === 'lobby:list') {
          if (Array.isArray(msg.rooms)) setPublicRooms(msg.rooms as PublicRoomSummary[]);
          if (typeof msg.onlinePlayers === 'number') setOnlinePlayers(msg.onlinePlayers);
        } else if (type === 'room:state') {
          const room = msg.room as OnlineRoomSnapshot;
          const role = (msg.yourRole as Color | 'spectator') ?? 'spectator';
          setLobbyError('');
          setActiveRoom(room);
          setYourRole(role);
          onRoomUpdateRef.current?.(room, role);
        } else if (type === 'room:error') {
          setLobbyError(
            typeof msg.message === 'string' ? msg.message : 'Помилка підключення',
          );
        }
      };

      ws.onclose = () => {
        if (!mountedRef.current) return;
        setConnected(false);
        wsRef.current = null;
        reconnectTimerRef.current = window.setTimeout(connect, 2200);
      };

      ws.onerror = () => {
        ws.close();
      };
    }

    connect();

    return () => {
      mountedRef.current = false;
      if (reconnectTimerRef.current !== null) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
    };
  }, []);

  const refreshLobby = useCallback(() => {
    setLobbyError('');
    send({ type: 'lobby:request' });
  }, [send]);

  const createRoom = useCallback(
    (params: CreateRoomParams) => {
      setLobbyError('');
      send({
        type: 'room:create',
        name: params.name,
        gameKind: params.gameKind,
        rules: params.rules,
        timeMinutes: params.timeMinutes,
        incrementSec: params.incrementSec,
        color: params.color,
        isPrivate: params.isPrivate,
      });
    },
    [send],
  );

  const joinRoomByCode = useCallback(
    (code: string) => {
      setLobbyError('');
      send({
        type: 'room:join',
        code: code.trim().toUpperCase(),
        name: playerNameRef.current,
      });
    },
    [send],
  );

  const joinRoomById = useCallback(
    (roomId: string) => {
      setLobbyError('');
      send({
        type: 'room:join',
        roomId,
        name: playerNameRef.current,
      });
    },
    [send],
  );

  const leaveRoom = useCallback(() => {
    send({ type: 'room:leave' });
    setActiveRoom(null);
    setYourRole(null);
  }, [send]);

  const sendMove = useCallback(
    (from: Square, to: Square, promotion?: ChessPieceType) => {
      send({ type: 'game:move', from, to, promotion });
    },
    [send],
  );

  const resign = useCallback(() => {
    send({ type: 'game:resign' });
  }, [send]);

  const offerDraw = useCallback(() => {
    send({ type: 'game:drawOffer' });
  }, [send]);

  const declineDraw = useCallback(() => {
    send({ type: 'game:drawDecline' });
  }, [send]);

  const requestRematch = useCallback(() => {
    send({ type: 'game:rematch' });
  }, [send]);

  const sendChat = useCallback(
    (text: string) => {
      send({ type: 'room:chat', text });
    },
    [send],
  );

  return {
    connected,
    onlinePlayers,
    publicRooms,
    lobbyError,
    activeRoom,
    yourRole,
    refreshLobby,
    createRoom,
    joinRoomByCode,
    joinRoomById,
    leaveRoom,
    sendMove,
    resign,
    offerDraw,
    declineDraw,
    requestRematch,
    sendChat,
  };
}
