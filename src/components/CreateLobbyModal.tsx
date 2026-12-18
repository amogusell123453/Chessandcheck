import { useState } from 'react';
import { X } from 'lucide-react';
import type { Color, GameKind, RulesVariant } from '../game/types';

export interface CreateRoomParams {
  name: string;
  gameKind: GameKind;
  rules: RulesVariant;
  timeMinutes: number;
  incrementSec: number;
  color: Color | 'random';
  isPrivate: boolean;
}

interface CreateLobbyModalProps {
  defaultName: string;
  defaultGameKind: GameKind;
  defaultRules: RulesVariant;
  onClose: () => void;
  onCreate: (params: CreateRoomParams) => void;
}

const TIME_PRESETS = [
  { label: '1+0', timeMinutes: 1, incrementSec: 0 },
  { label: '3+2', timeMinutes: 3, incrementSec: 2 },
  { label: '5+0', timeMinutes: 5, incrementSec: 0 },
  { label: '5+3', timeMinutes: 5, incrementSec: 3 },
  { label: '10+0', timeMinutes: 10, incrementSec: 0 },
  { label: 'Без ліміту', timeMinutes: 0, incrementSec: 0 },
];

export function CreateLobbyModal({
  defaultName,
  defaultGameKind,
  defaultRules,
  onClose,
  onCreate,
}: CreateLobbyModalProps) {
  const [name, setName] = useState(defaultName);
  const [gameKind, setGameKind] = useState<GameKind>(defaultGameKind);
  const [rules, setRules] = useState<RulesVariant>(defaultRules);
  const [presetIdx, setPresetIdx] = useState(3); // 5+3
  const [color, setColor] = useState<Color | 'random'>('random');
  const [isPrivate, setIsPrivate] = useState(false);
  const [error, setError] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Введіть ваше ім’я');
      return;
    }
    const preset = TIME_PRESETS[presetIdx];
    onCreate({
      name: trimmed.slice(0, 24),
      gameKind,
      rules,
      timeMinutes: preset.timeMinutes,
      incrementSec: preset.incrementSec,
      color,
      isPrivate,
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-lobby-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-lg border border-white/10 bg-[#262421] p-6 text-[#f2f0ec] shadow-2xl"
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 id="create-lobby-title" className="font-display text-xl font-bold">
            Створити онлайн-лобі
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити вікно"
            className="rounded p-1.5 text-[#9c9993] hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[#c4c0b9]">Ваше ім’я</span>
            <input
              type="text"
              value={name}
              maxLength={24}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="Наприклад, Андрій"
              className="rounded-md border border-white/10 bg-[#1d1b19] px-3 py-2 text-[#f2f0ec] focus:border-[#81b64c] focus:outline-none"
            />
            {error && <span className="text-xs text-[#eb6150]">{error}</span>}
          </label>

          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[#c4c0b9]">Гра</span>
            <div className="grid grid-cols-2 gap-1.5 rounded-md bg-[#1d1b19] p-1">
              {(
                [
                  { id: 'checkers', label: 'Шашки' },
                  { id: 'chess', label: 'Шахи' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setGameKind(opt.id)}
                  className={`rounded-[4px] py-2 text-xs font-bold transition-colors ${
                    gameKind === opt.id
                      ? 'bg-[#81b64c] text-white'
                      : 'text-[#9c9993] hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {gameKind === 'checkers' && (
            <div className="flex flex-col gap-1.5 text-sm">
              <span className="font-medium text-[#c4c0b9]">Правила шашок</span>
              <div className="grid grid-cols-2 gap-1.5 rounded-md bg-[#1d1b19] p-1">
                {(['ukrainian', 'english'] as RulesVariant[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setRules(v)}
                    className={`rounded-[4px] py-2 text-xs font-semibold transition-colors ${
                      rules === v
                        ? 'bg-[#3d3a35] text-white'
                        : 'text-[#9c9993] hover:text-white'
                    }`}
                  >
                    {v === 'ukrainian' ? 'Українські 8×8' : 'Англійські 8×8'}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[#c4c0b9]">Контроль часу</span>
            <div className="grid grid-cols-3 gap-1.5">
              {TIME_PRESETS.map((p, idx) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => setPresetIdx(idx)}
                  className={`rounded-[5px] py-2 font-mono text-xs font-semibold font-tabular transition-colors ${
                    presetIdx === idx
                      ? 'bg-[#81b64c] text-white'
                      : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-1.5 text-sm">
            <span className="font-medium text-[#c4c0b9]">Колір</span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'w', label: 'Білі' },
                  { id: 'random', label: 'Випадково' },
                  { id: 'b', label: 'Чорні' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setColor(opt.id)}
                  className={`rounded-[5px] py-2 text-xs font-semibold transition-colors ${
                    color === opt.id
                      ? 'bg-[#3d3a35] text-white ring-1 ring-[#81b64c]'
                      : 'bg-[#1d1b19] text-[#bab7b1] hover:bg-[#33302c]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 text-sm text-[#c4c0b9]">
            <input
              type="checkbox"
              checked={isPrivate}
              onChange={(e) => setIsPrivate(e.target.checked)}
              className="h-4 w-4 accent-[#81b64c]"
            />
            <span>Приватна кімната (вхід лише за кодом)</span>
          </label>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onClose}
            className="rounded-md px-4 py-2 text-sm font-semibold text-[#bab7b1] hover:bg-white/[0.06] hover:text-white"
          >
            Скасувати
          </button>
          <button
            type="submit"
            className="rounded-md bg-[#81b64c] px-5 py-2 text-sm font-bold text-white shadow-[0_3px_0_#5c8532] hover:bg-[#90c35c] active:translate-y-[1px]"
          >
            Створити
          </button>
        </div>
      </form>
    </div>
  );
}
