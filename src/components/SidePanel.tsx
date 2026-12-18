import { useState } from 'react';
import {
  ChevronFirst,
  ChevronLeft,
  ChevronRight,
  ChevronLast,
  RotateCw,
  Volume2,
  VolumeX,
  Undo2,
  Lightbulb,
  Flag,
  Handshake,
  Plus,
  Copy,
  Check,
  Send,
  LogOut,
  Users,
  RefreshCw,
} from 'lucide-react';
import { formatEvalScore } from '../game/engine';
import {
  BOARD_THEMES,
  CLASSIFICATION_META,
  DIFFICULTY_META,
  RULES_META,
  type BoardMode,
  type BoardTheme,
  type ChatMessage,
  type Color,
  type DifficultyLevel,
  type EngineAnalysis,
  type GameKind,
  type GameMode,
  type HistoryEntry,
  type Move,
  type OnlineRoomSnapshot,
  type PublicRoomSummary,
  type RulesVariant,
} from '../game/types';
import { EvalSparkline } from './EvalSparkline';

export type SideTab = 'game' | 'analysis' | 'lobby';

interface SidePanelProps {
  activeTab: SideTab;
  onChangeTab: (tab: SideTab) => void;
  gameKind: GameKind;
  onChangeGameKind: (kind: GameKind) => void;
  gameMode: GameMode;
  rules: RulesVariant;
  onChangeRules: (rules: RulesVariant) => void;
  difficulty: DifficultyLevel;
  onChangeDifficulty: (d: DifficultyLevel) => void;
  playerColor: Color;
  onChangePlayerColor: (c: Color) => void;
  boardMode: BoardMode;
  onChangeBoardMode: (m: BoardMode) => void;
  tiltDeg: number;
  onChangeTiltDeg: (deg: number) => void;
  boardTheme: BoardTheme;
  onChangeBoardTheme: (t: BoardTheme) => void;
  soundOn: boolean;
  onToggleSound: () => void;
  onFlipBoard: () => void;
  // History & Navigation
  history: HistoryEntry[];
  activePly: number;
  onSelectPly: (ply: number) => void;
  // Analysis
  engineEnabled: boolean;
  onToggleEngine: () => void;
  showBestArrow: boolean;
  onToggleBestArrow: () => void;
  analysis: EngineAnalysis | null;
  analyzing: boolean;
  onHoverLineMove: (move: Move | null) => void;
  // Actions
  onNewGame: () => void;
  onStartLocal: () => void;
  onStartAnalysis: () => void;
  onUndo: () => void;
  canUndo: boolean;
  onHint: () => void;
  // Multiplayer
  wsConnected: boolean;
  onlinePlayers: number;
  playerName: string;
  onChangePlayerName: (name: string) => void;
  publicRooms: PublicRoomSummary[];
  lobbyError: string;
  onRefreshLobby: () => void;
  onOpenCreateLobby: () => void;
  onJoinByCode: (code: string) => void;
  onJoinRoom: (roomId: string) => void;
  onlineRoom: OnlineRoomSnapshot | null;
  onlineRole: Color | 'spectator' | null;
  onLeaveRoom: () => void;
  onResign: () => void;
  onOfferDraw: () => void;
  onDeclineDraw: () => void;
  onSendChat: (text: string) => void;
}

export function SidePanel({
  activeTab,
  onChangeTab,
  gameKind,
  onChangeGameKind,
  gameMode,
  rules,
  onChangeRules,
  difficulty,
  onChangeDifficulty,
  playerColor,
  onChangePlayerColor,
  boardMode,
  onChangeBoardMode,
  tiltDeg,
  onChangeTiltDeg,
  boardTheme,
  onChangeBoardTheme,
  soundOn,
  onToggleSound,
  onFlipBoard,
  history,
  activePly,
  onSelectPly,
  engineEnabled,
  onToggleEngine,
  showBestArrow,
  onToggleBestArrow,
  analysis,
  analyzing,
  onHoverLineMove,
  onNewGame,
  onStartLocal,
  onStartAnalysis,
  onUndo,
  canUndo,
  onHint,
  wsConnected,
  onlinePlayers,
  playerName,
  onChangePlayerName,
  publicRooms,
  lobbyError,
  onRefreshLobby,
  onOpenCreateLobby,
  onJoinByCode,
  onJoinRoom,
  onlineRoom,
  onlineRole,
  onLeaveRoom,
  onResign,
  onOfferDraw,
  onDeclineDraw,
  onSendChat,
}: SidePanelProps) {
  const [joinCode, setJoinCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [chatText, setChatText] = useState('');

  // Group moves into pairs (White, Black)
  const movePairs: Array<{ num: number; w?: HistoryEntry; b?: HistoryEntry; wPly: number; bPly: number }> = [];
  for (let i = 0; i < history.length; i += 2) {
    movePairs.push({
      num: Math.floor(i / 2) + 1,
      w: history[i],
      b: history[i + 1],
      wPly: i + 1,
      bPly: i + 2,
    });
  }

  function handleCopyCode() {
    if (!onlineRoom) return;
    navigator.clipboard?.writeText(onlineRoom.code).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  function handleChatSubmit(e: React.FormEvent) {
    e.preventDefault();
    const t = chatText.trim();
    if (!t) return;
    onSendChat(t);
    setChatText('');
  }

  const incomingDrawOffer =
    onlineRoom &&
    onlineRoom.status === 'active' &&
    onlineRoom.drawOfferBy &&
    (onlineRole === 'w' || onlineRole === 'b') &&
    onlineRoom.drawOfferBy !== onlineRole;

  return (
    <aside
      className="flex h-full w-full flex-col overflow-hidden rounded-lg bg-[#262421] text-[#f2f0ec] shadow-xl lg:max-h-[calc(100vh-32px)] lg:w-[348px] xl:w-[372px]"
      aria-label="Панель керування партією"
    >
      {/* Clean segmented tab bar */}
      <div
        className="grid shrink-0 grid-cols-3 border-b border-white/[0.08] bg-[#201e1b]"
        role="tablist"
        aria-label="Розділи панелі"
      >
        {(
          [
            { id: 'game', label: 'Партія' },
            { id: 'analysis', label: 'Аналіз' },
            { id: 'lobby', label: 'Лобі' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            onClick={() => onChangeTab(tab.id)}
            className={`whitespace-nowrap border-b-2 py-3 text-sm font-semibold transition-colors ${
              activeTab === tab.id
                ? 'border-[#81b64c] bg-[#262421] text-[#f2f0ec]'
                : 'border-transparent text-[#9c9993] hover:text-[#e2dfda]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* GAME TAB */}
      {activeTab === 'game' && (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Online room banner */}
          {gameMode === 'online' && onlineRoom && (
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] bg-[#2d2a26] px-3 py-2">
              <div className="min-w-0 text-xs">
                <span className="text-[#9c9993]">Код кімнати: </span>
                <span className="font-mono font-bold text-[#f2f0ec]">{onlineRoom.code}</span>
                {onlineRoom.status === 'waiting' && (
                  <span className="ml-2 text-[#f5a623]">очікуємо суперника…</span>
                )}
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  aria-label="Скопіювати код кімнати"
                  className="flex items-center gap-1 rounded px-2 py-1 text-xs font-medium text-[#bab7b1] hover:bg-white/10 hover:text-white"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-[#81b64c]" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copied ? 'Ок' : 'Копія'}</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  aria-label="Покинути кімнату"
                  className="rounded p-1.5 text-[#9c9993] hover:bg-white/10 hover:text-[#eb6150]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Incoming draw offer prompt */}
          {incomingDrawOffer && (
            <div className="flex items-center justify-between gap-2 border-b border-[#81b64c]/30 bg-[#323d28] px-3 py-2 text-xs">
              <span className="font-medium text-[#e9f5dc]">Суперник пропонує нічию</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={onOfferDraw}
                  className="rounded bg-[#81b64c] px-2.5 py-1 font-bold text-white hover:bg-[#90c35c]"
                >
                  Так
                </button>
                <button
                  type="button"
                  onClick={onDeclineDraw}
                  className="rounded bg-[#44403b] px-2.5 py-1 font-semibold text-[#e2dfda] hover:bg-[#524e48]"
                >
                  Ні
                </button>
              </div>
            </div>
          )}

          {/* Quick view bar (2D/3D switch right in game tab too!) */}
          <div className="flex items-center justify-between gap-2 border-b border-white/[0.07] px-3 py-2">
            <div className="flex items-center gap-1 rounded bg-[#1d1b19] p-0.5" role="group" aria-label="Вигляд дошки">
              {(['2d', '3d'] as BoardMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeBoardMode(m)}
                  aria-pressed={boardMode === m}
                  className={`rounded-[3px] px-2.5 py-1 text-xs font-bold uppercase transition-colors ${
                    boardMode === m
                      ? 'bg-[#81b64c] text-white'
                      : 'text-[#9c9993] hover:text-white'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
            <span className="text-xs text-[#9c9993]">
              {gameKind === 'chess' ? 'Шахи' : RULES_META[rules].label}
              {gameMode === 'ai' ? ` · ${DIFFICULTY_META[difficulty].label}` : ''}
            </span>
          </div>

          {/* Move list */}
          <div className="slim-scroll min-h-[160px] flex-1 overflow-y-auto px-2 py-2">
            {movePairs.length === 0 ? (
              <div className="flex h-full min-h-[120px] flex-col items-center justify-center gap-1 px-4 text-center text-xs text-[#8b8882]">
                <p className="font-medium text-[#bab7b1]">Зробіть перший хід</p>
                <p>ПКМ — червона мітка · ПКМ + тягнути — стрілка</p>
              </div>
            ) : (
              <div className="flex flex-col">
                {movePairs.map((pair) => (
                  <div
                    key={pair.num}
                    className={`grid grid-cols-[28px_1fr_1fr] items-center gap-1 rounded px-1 py-0.5 text-sm ${
                      pair.num % 2 === 0 ? 'bg-white/[0.03]' : ''
                    }`}
                  >
                    <span className="font-mono text-xs text-[#8b8882] font-tabular">
                      {pair.num}.
                    </span>
                    <MoveCell
                      entry={pair.w}
                      active={activePly === pair.wPly}
                      onClick={() => onSelectPly(pair.wPly)}
                    />
                    {pair.b ? (
                      <MoveCell
                        entry={pair.b}
                        active={activePly === pair.bPly}
                        onClick={() => onSelectPly(pair.bPly)}
                      />
                    ) : (
                      <span />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Inline chat when in online multiplayer */}
          {gameMode === 'online' && onlineRoom && (
            <div className="border-t border-white/[0.08] bg-[#211f1c]">
              <div className="slim-scroll flex max-h-28 flex-col gap-1 overflow-y-auto px-3 py-2 text-xs">
                {onlineRoom.chat.length === 0 ? (
                  <span className="text-[#787570]">Чат кімнати порожній</span>
                ) : (
                  onlineRoom.chat.map((msg: ChatMessage) => (
                    <div key={msg.id} className="leading-snug">
                      <span className="font-semibold text-[#c4c0b9]">
                        {msg.senderName}:{' '}
                      </span>
                      <span className="text-[#e8e5e0] break-words">{msg.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleChatSubmit} className="flex border-t border-white/[0.07]">
                <input
                  type="text"
                  value={chatText}
                  maxLength={240}
                  onChange={(e) => setChatText(e.target.value)}
                  placeholder="Написати в чат…"
                  aria-label="Повідомлення в чат"
                  className="min-w-0 flex-1 bg-transparent px-3 py-2 text-xs text-[#f2f0ec] placeholder:text-[#787570] focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Надіслати повідомлення"
                  className="px-3 text-[#9c9993] hover:text-[#81b64c]"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* Evaluation history sparkline */}
          <EvalSparkline
            history={history}
            activePly={activePly}
            onSelectPly={onSelectPly}
          />

          {/* Step-through navigation toolbar */}
          <div className="grid grid-cols-6 gap-1 border-t border-white/[0.07] bg-[#201e1b] p-2">
            <NavBtn
              label="На початок"
              onClick={() => onSelectPly(0)}
              disabled={activePly === 0}
            >
              <ChevronFirst className="h-4 w-4" />
            </NavBtn>
            <NavBtn
              label="Попередній хід"
              onClick={() => onSelectPly(Math.max(0, activePly - 1))}
              disabled={activePly === 0}
            >
              <ChevronLeft className="h-4 w-4" />
            </NavBtn>
            <NavBtn
              label="Наступний хід"
              onClick={() => onSelectPly(Math.min(history.length, activePly + 1))}
              disabled={activePly >= history.length}
            >
              <ChevronRight className="h-4 w-4" />
            </NavBtn>
            <NavBtn
              label="В кінець"
              onClick={() => onSelectPly(history.length)}
              disabled={activePly >= history.length}
            >
              <ChevronLast className="h-4 w-4" />
            </NavBtn>
            <NavBtn label="Перевернути дошку" onClick={onFlipBoard}>
              <RotateCw className="h-4 w-4" />
            </NavBtn>
            <NavBtn
              label={soundOn ? 'Вимкнути звук' : 'Увімкнути звук'}
              onClick={onToggleSound}
            >
              {soundOn ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
            </NavBtn>
          </div>

          {/* Primary action buttons */}
          <div className="grid grid-cols-3 gap-1.5 border-t border-white/[0.07] p-2.5">
            {gameMode === 'online' ? (
              <>
                <button
                  type="button"
                  onClick={onOfferDraw}
                  disabled={!onlineRoom || onlineRoom.status !== 'active' || onlineRole === 'spectator'}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#36332f] py-2 text-xs font-semibold text-[#e2dfda] hover:bg-[#44403b] disabled:opacity-40"
                >
                  <Handshake className="h-3.5 w-3.5" />
                  <span>Нічия</span>
                </button>
                <button
                  type="button"
                  onClick={onResign}
                  disabled={!onlineRoom || onlineRoom.status !== 'active' || onlineRole === 'spectator'}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#36332f] py-2 text-xs font-semibold text-[#eb6150] hover:bg-[#4b312d] disabled:opacity-40"
                >
                  <Flag className="h-3.5 w-3.5" />
                  <span>Здатися</span>
                </button>
                <button
                  type="button"
                  onClick={onLeaveRoom}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#36332f] py-2 text-xs font-semibold text-[#bab7b1] hover:bg-[#44403b]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  <span>Вийти</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={onUndo}
                  disabled={!canUndo}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#36332f] py-2 text-xs font-semibold text-[#e2dfda] hover:bg-[#44403b] disabled:opacity-40"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>Назад</span>
                </button>
                <button
                  type="button"
                  onClick={onHint}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#36332f] py-2 text-xs font-semibold text-[#e2dfda] hover:bg-[#44403b]"
                >
                  <Lightbulb className="h-3.5 w-3.5 text-[#f7c631]" />
                  <span>Підказка</span>
                </button>
                <button
                  type="button"
                  onClick={onNewGame}
                  className="flex items-center justify-center gap-1.5 rounded bg-[#81b64c] py-2 text-xs font-bold text-white hover:bg-[#90c35c]"
                >
                  <span>Нова</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {/* ANALYSIS & SETTINGS TAB */}
      {activeTab === 'analysis' && (
        <div className="slim-scroll flex min-h-0 flex-1 flex-col gap-3.5 overflow-y-auto p-3.5 text-sm">
          {/* Live engine panel */}
          <section className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-bold text-[#f2f0ec]">
                Аналіз рушія
              </h3>
              <button
                type="button"
                onClick={onToggleEngine}
                aria-pressed={engineEnabled}
                className={`rounded px-2.5 py-1 text-xs font-bold transition-colors ${
                  engineEnabled
                    ? 'bg-[#81b64c] text-white'
                    : 'bg-[#36332f] text-[#9c9993] hover:text-white'
                }`}
              >
                {engineEnabled ? 'Увімк.' : 'Вимк.'}
              </button>
            </div>

            {engineEnabled && (
              <>
                <div className="flex items-center justify-between rounded-md bg-[#1d1b19] px-3 py-2 text-xs">
                  <span className="font-mono text-base font-bold font-tabular text-[#f2f0ec]">
                    {analysis ? formatEvalScore(analysis.score, analysis.mateIn) : '0.0'}
                  </span>
                  <span className="text-[#9c9993] font-tabular">
                    {analyzing
                      ? 'Рахуємо…'
                      : analysis
                        ? `Глибина ${analysis.depth} · ${analysis.timeMs} мс`
                        : 'Готово'}
                  </span>
                </div>

                {/* Engine best-move arrow toggle */}
                <label className="flex cursor-pointer items-center justify-between text-xs text-[#c4c0b9]">
                  <span>Зелена стрілка найкращого ходу</span>
                  <input
                    type="checkbox"
                    checked={showBestArrow}
                    onChange={onToggleBestArrow}
                    className="h-4 w-4 accent-[#81b64c]"
                  />
                </label>

                {/* Top 3 lines */}
                {analysis && analysis.lines.length > 0 && (
                  <div className="flex flex-col gap-1">
                    {analysis.lines.map((line, i) => (
                      <div
                        key={i}
                        onMouseEnter={() => onHoverLineMove(line.pv[0] ?? null)}
                        onMouseLeave={() => onHoverLineMove(null)}
                        className="flex items-baseline gap-2 rounded bg-[#1d1b19] px-2.5 py-1.5 text-xs hover:bg-[#312e2a]"
                      >
                        <span className="w-11 shrink-0 font-mono font-bold font-tabular text-[#81b64c]">
                          {formatEvalScore(line.score, line.mateIn)}
                        </span>
                        <span className="truncate font-mono text-[#d8d5ce]">
                          {line.pv.map((m) => m.notation).join(' ')}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </section>

          <hr className="border-white/[0.07]" />

          {/* Board 2D / 3D & Theme */}
          <section className="flex flex-col gap-3">
            <h3 className="font-display text-sm font-bold text-[#f2f0ec]">
              Дошка та вигляд
            </h3>
            <div className="grid grid-cols-2 gap-1 rounded-md bg-[#1d1b19] p-1">
              {(['2d', '3d'] as BoardMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeBoardMode(m)}
                  className={`rounded-[4px] py-1.5 text-xs font-bold uppercase ${
                    boardMode === m
                      ? 'bg-[#3d3a35] text-white'
                      : 'text-[#9c9993] hover:text-white'
                  }`}
                >
                  {m === '2d' ? '2D Плоска' : '3D Легка'}
                </button>
              ))}
            </div>

            {boardMode === '3d' && (
              <label className="flex flex-col gap-1 text-xs text-[#c4c0b9]">
                <div className="flex justify-between">
                  <span>Кут нахилу 3D</span>
                  <span className="font-mono font-tabular">{tiltDeg}°</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={44}
                  value={tiltDeg}
                  onChange={(e) => onChangeTiltDeg(Number(e.target.value))}
                  className="accent-[#81b64c]"
                />
              </label>
            )}

            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(BOARD_THEMES) as BoardTheme[]).map((t) => {
                const info = BOARD_THEMES[t];
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onChangeBoardTheme(t)}
                    className={`flex flex-col items-center gap-1 rounded-md p-2 text-xs transition-colors ${
                      boardTheme === t
                        ? 'bg-[#3d3a35] text-white ring-1 ring-[#81b64c]'
                        : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                    }`}
                  >
                    <span className="flex h-4 w-8 overflow-hidden rounded-[2px]">
                      <span className="flex-1" style={{ backgroundColor: info.light }} />
                      <span className="flex-1" style={{ backgroundColor: info.dark }} />
                    </span>
                    <span className="whitespace-nowrap">{info.label}</span>
                  </button>
                );
              })}
            </div>
          </section>

          <hr className="border-white/[0.07]" />

          {/* New game settings (AI / Local / Analysis) */}
          <section className="flex flex-col gap-3">
            <h3 className="font-display text-sm font-bold text-[#f2f0ec]">
              Режим і складність
            </h3>

            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: 'checkers', label: 'Шашки' },
                  { id: 'chess', label: 'Шахи' },
                ] as const
              ).map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => onChangeGameKind(g.id)}
                  className={`rounded-[5px] py-2 text-xs font-bold ${
                    gameKind === g.id
                      ? 'bg-[#81b64c] text-white'
                      : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                  }`}
                >
                  {g.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(Object.keys(DIFFICULTY_META) as DifficultyLevel[]).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => onChangeDifficulty(d)}
                  className={`rounded-[5px] px-2.5 py-2 text-left text-xs transition-colors ${
                    difficulty === d
                      ? 'bg-[#3d3a35] text-white ring-1 ring-[#81b64c]'
                      : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                  }`}
                >
                  <div className="font-semibold">{DIFFICULTY_META[d].label}</div>
                  <div className="font-mono text-[10px] text-[#9c9993] font-tabular">
                    ~{DIFFICULTY_META[d].elo}
                  </div>
                </button>
              ))}
            </div>

            {gameKind === 'checkers' && (
              <div className="grid grid-cols-2 gap-1.5">
                {(['ukrainian', 'english'] as RulesVariant[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => onChangeRules(v)}
                    className={`rounded-[5px] py-2 text-xs font-semibold ${
                      rules === v
                        ? 'bg-[#3d3a35] text-white ring-1 ring-[#81b64c]'
                        : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                    }`}
                  >
                    {RULES_META[v].label}
                  </button>
                ))}
              </div>
            )}

            <div className="grid grid-cols-2 gap-1.5">
              {(['w', 'b'] as Color[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onChangePlayerColor(c)}
                  className={`rounded-[5px] py-1.5 text-xs font-semibold ${
                    playerColor === c
                      ? 'bg-[#3d3a35] text-white ring-1 ring-[#81b64c]'
                      : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                  }`}
                >
                  {c === 'w' ? 'Грати білими' : 'Грати чорними'}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-1">
              <button
                type="button"
                onClick={onStartLocal}
                className="rounded bg-[#36332f] py-2 text-xs font-semibold text-[#e2dfda] hover:bg-[#44403b]"
              >
                Удвох за ПК
              </button>
              <button
                type="button"
                onClick={onStartAnalysis}
                className="rounded bg-[#36332f] py-2 text-xs font-semibold text-[#e2dfda] hover:bg-[#44403b]"
              >
                Вільний аналіз
              </button>
            </div>
          </section>
        </div>
      )}

      {/* MULTIPLAYER LOBBY TAB */}
      {activeTab === 'lobby' && (
        <div className="flex min-h-0 flex-1 flex-col gap-3 p-3.5 text-sm">
          <div className="flex items-center justify-between text-xs text-[#9c9993]">
            <span className="flex items-center gap-1.5">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: wsConnected ? '#81b64c' : '#eb6150' }}
              />
              {wsConnected ? 'Підключено до сервера' : 'Відсутній зв’язок'}
            </span>
            <span className="flex items-center gap-1 font-tabular">
              <Users className="h-3.5 w-3.5" />
              {onlinePlayers}
            </span>
          </div>

          <label className="flex flex-col gap-1 text-xs">
            <span className="text-[#9c9993]">Ваш нік</span>
            <input
              type="text"
              value={playerName}
              maxLength={24}
              onChange={(e) => onChangePlayerName(e.target.value)}
              placeholder="Гравець"
              className="rounded bg-[#1d1b19] px-3 py-2 text-sm text-[#f2f0ec] border border-white/10 focus:border-[#81b64c] focus:outline-none"
            />
          </label>

          <button
            type="button"
            onClick={onOpenCreateLobby}
            className="flex w-full items-center justify-center gap-2 rounded-md bg-[#81b64c] px-4 py-2.5 text-sm font-bold text-white shadow-[0_3px_0_#5c8532] hover:bg-[#90c35c] active:translate-y-[1px]"
          >
            <Plus className="h-4 w-4" />
            <span>Створити кімнату</span>
          </button>

          {/* Join by code */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (joinCode.trim()) onJoinByCode(joinCode.trim());
            }}
            className="flex gap-1.5"
          >
            <input
              type="text"
              value={joinCode}
              maxLength={8}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="Код кімнати"
              aria-label="Код кімнати"
              className="min-w-0 flex-1 rounded bg-[#1d1b19] px-3 py-2 font-mono text-xs uppercase text-[#f2f0ec] border border-white/10 focus:border-[#81b64c] focus:outline-none"
            />
            <button
              type="submit"
              className="rounded bg-[#3d3a35] px-3.5 py-2 text-xs font-semibold text-[#f2f0ec] hover:bg-[#4c4842]"
            >
              Увійти
            </button>
          </form>

          {lobbyError && (
            <p className="text-xs font-medium text-[#eb6150]">{lobbyError}</p>
          )}

          {/* Active rooms list */}
          <div className="mt-1 flex items-center justify-between border-t border-white/[0.07] pt-2.5">
            <span className="text-xs font-semibold text-[#c4c0b9]">
              Відкриті лобі ({publicRooms.length})
            </span>
            <button
              type="button"
              onClick={onRefreshLobby}
              aria-label="Оновити список лобі"
              className="rounded p-1 text-[#9c9993] hover:bg-white/10 hover:text-white"
            >
              <RefreshCw className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="slim-scroll min-h-[140px] flex-1 overflow-y-auto">
            {publicRooms.length === 0 ? (
              <div className="flex h-full min-h-[110px] flex-col items-center justify-center gap-1 text-center text-xs text-[#8b8882]">
                <p>Немає відкритих кімнат</p>
                <p>Створіть першу та поділіться кодом</p>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {publicRooms.map((room) => (
                  <div
                    key={room.id}
                    className="flex items-center justify-between gap-2 rounded-md bg-[#1d1b19] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-xs font-bold text-[#f2f0ec]">
                        {room.hostName}
                      </div>
                      <div className="text-[11px] text-[#9c9993] font-tabular">
                        {room.gameKind === 'chess' ? 'ШАХИ' : RULES_META[room.rules].short} ·{' '}
                        {room.timeMinutes > 0
                          ? `${room.timeMinutes}+${room.incrementSec}`
                          : '∞'}{' '}
                        · {room.code}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onJoinRoom(room.id)}
                      className={`shrink-0 rounded px-3 py-1.5 text-xs font-bold transition-colors ${
                        room.status === 'waiting'
                          ? 'bg-[#81b64c] text-white hover:bg-[#90c35c]'
                          : 'bg-[#36332f] text-[#bab7b1] hover:bg-[#46423d]'
                      }`}
                    >
                      {room.status === 'waiting' ? 'Грати' : 'Огляд'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}

function MoveCell({
  entry,
  active,
  onClick,
}: {
  entry?: HistoryEntry;
  active: boolean;
  onClick: () => void;
}) {
  if (!entry) return <span />;
  const meta = entry.classification
    ? CLASSIFICATION_META[entry.classification]
    : null;
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-between gap-1 rounded px-1.5 py-1 text-left font-mono text-xs transition-colors ${
        active
          ? 'bg-[#45423c] font-bold text-white'
          : 'text-[#d8d5ce] hover:bg-white/[0.06]'
      }`}
    >
      <span className="truncate">{entry.move.notation}</span>
      {meta && (
        <span
          className="shrink-0 font-bold"
          style={{ color: meta.color }}
          title={meta.label}
        >
          {meta.symbol}
        </span>
      )}
    </button>
  );
}

function NavBtn({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      disabled={disabled}
      className="flex items-center justify-center rounded bg-[#2c2a26] py-2 text-[#c4c0b9] transition-colors hover:bg-[#3c3934] hover:text-white disabled:opacity-30"
    >
      {children}
    </button>
  );
}
