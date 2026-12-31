'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { cloudEnabled, logout } from '@/lib/firebase';
import { pictureStudents, readDeviceRoster, refreshBeforeSignOut, verifyPicture } from '@/lib/picture-roster';
import * as dataModule from '@/lib/data';
import type { ActivityResult, Domain, Student } from '@/lib/data';
import {
  getStudentActivities,
  subscribeToTeacherDashboard,
} from '@/lib/teacher-dashboard-data';

/* ============================================================================
 * 1. TYPES & INTERFACES
 * ============================================================================ */

type ActivityFormat = 'matching' | 'counting' | 'sorting';

interface ActivityOption {
  id: string;
  label: string;
  emoji?: string;
}

interface SortingBucket {
  id: string;
  label: string;
  emoji?: string;
}

interface SortingItem {
  id: string;
  label: string;
  emoji: string;
  categoryId: string;
}

interface Activity {
  id: string;
  title: string;
  domain: Domain;
  format: ActivityFormat;
  description?: string;
  prompt?: string;
  promptEmoji?: string;
  options?: ActivityOption[];
  correctAnswer?: string;
  targetCount?: number;
  itemEmoji?: string;
  itemLabel?: string;
  numberOptions?: number[];
  categories?: [SortingBucket, SortingBucket];
  items?: SortingItem[];
}

interface FormatTheme {
  label: string;
  emoji: string;
  cardClass: string;
  iconBgClass: string;
  badgeClass: string;
  playButtonClass: string;
}

interface MatchingRound {
  kind: 'matching';
  id: string;
  promptText: string;
  promptEmoji?: string;
  spokenText: string;
  options: ActivityOption[];
  correctId: string;
}

interface CountingRound {
  kind: 'counting';
  id: string;
  promptText: string;
  itemEmoji: string;
  itemLabel: string;
  targetCount: number;
  spokenText: string;
  options: number[];
  correctId: string;
}

interface SortingCategoryView extends SortingBucket {
  accentClass: string;
}

interface SortingRound {
  kind: 'sorting';
  id: string;
  promptText: string;
  itemEmoji: string;
  itemLabel: string;
  spokenText: string;
  categories: [SortingCategoryView, SortingCategoryView];
  correctId: string;
}

type ActivityRound = MatchingRound | CountingRound | SortingRound;

interface FeedbackState {
  status: 'idle' | 'correct' | 'wrong';
  message: string;
  selectedId: string | null;
  feedbackTimeMs: number | null;
}

interface SessionSummary {
  result: ActivityResult;
  activity: Activity;
  correctCount: number;
  totalRounds: number;
}


/* ============================================================================
 * 2. CONSTANTS, THEME MAP & OPTIONAL DEMO SAMPLES
 * ============================================================================ */

const STORAGE_KEYS = {
  activities: 'ppdk_activities',
} as const;

const DOMAIN_LABELS: Record<Domain, string> = {
  literacy: 'Literacy',
  numeracy: 'Numeracy',
  cognitive: 'Cognitive',
  communication: 'Communication',
  social: 'Social',
};

const FORMAT_THEMES: Record<ActivityFormat, FormatTheme> = {
  matching: {
    label: 'Matching',
    emoji: '🔤',
    cardClass:
      'bg-sky-50 border-sky-400 text-sky-950 shadow-[0_8px_0_0_#38bdf8] hover:bg-sky-100',
    iconBgClass: 'bg-sky-200 border-sky-400',
    badgeClass: 'bg-sky-200 text-sky-900',
    playButtonClass: 'bg-sky-600 text-white',
  },
  counting: {
    label: 'Counting',
    emoji: '🔢',
    cardClass:
      'bg-emerald-50 border-emerald-400 text-emerald-950 shadow-[0_8px_0_0_#34d399] hover:bg-emerald-100',
    iconBgClass: 'bg-emerald-200 border-emerald-400',
    badgeClass: 'bg-emerald-200 text-emerald-900',
    playButtonClass: 'bg-emerald-600 text-white',
  },
  sorting: {
    label: 'Sorting',
    emoji: '🗂️',
    cardClass:
      'bg-amber-50 border-amber-400 text-amber-950 shadow-[0_8px_0_0_#fbbf24] hover:bg-amber-100',
    iconBgClass: 'bg-amber-200 border-amber-400',
    badgeClass: 'bg-amber-200 text-amber-900',
    playButtonClass: 'bg-amber-500 text-slate-950',
  },
};

const SORTING_BUCKET_STYLES: [string, string] = [
  'bg-rose-50 border-rose-400 text-rose-950 shadow-[0_6px_0_0_#fb7185] hover:bg-rose-100',
  'bg-violet-50 border-violet-400 text-violet-950 shadow-[0_6px_0_0_#a78bfa] hover:bg-violet-100',
];


/**
 * Standalone demo seed — NEVER loaded automatically.
 * Only written to `localStorage` when the user explicitly clicks
 * "Load Sample Questions" in the empty state.
 */
const DEMO_SAMPLE_ACTIVITIES: Activity[] = [
  {
    id: 'sample-matching-1',
    title: 'Find the Apple',
    domain: 'literacy',
    format: 'matching',
    description: 'Read the word and tap the matching picture.',
    prompt: 'APPLE',
    options: [
      { id: 'apple', label: 'Apple', emoji: '🍎' },
      { id: 'bus', label: 'Bus', emoji: '🚌' },
      { id: 'dog', label: 'Dog', emoji: '🐶' },
      { id: 'star', label: 'Star', emoji: '⭐' },
    ],
    correctAnswer: 'apple',
  },
  {
    id: 'sample-counting-1',
    title: 'Count the Stars',
    domain: 'numeracy',
    format: 'counting',
    description: 'Count each star and tap the right number.',
    prompt: 'How many stars?',
    itemEmoji: '⭐',
    itemLabel: 'stars',
    targetCount: 5,
    numberOptions: [3, 4, 5, 6],
  },
  {
    id: 'sample-sorting-1',
    title: 'Fruits or Animals?',
    domain: 'cognitive',
    format: 'sorting',
    description: 'Sort each picture into the right basket.',
    prompt: 'Where does this belong?',
    categories: [
      { id: 'fruits', label: 'Fruits', emoji: '🍎' },
      { id: 'animals', label: 'Animals', emoji: '🐾' },
    ],
    items: [
      { id: 'banana', label: 'Banana', emoji: '🍌', categoryId: 'fruits' },
      { id: 'dog', label: 'Dog', emoji: '🐶', categoryId: 'animals' },
      { id: 'grapes', label: 'Grapes', emoji: '🍇', categoryId: 'fruits' },
    ],
  },
];

const ENCOURAGING_CORRECT = ['Great job!', 'Awesome!', 'You did it!'];
const ENCOURAGING_WRONG = ['Try again!', 'Almost! Try again!'];

/* ============================================================================
 * 3. PURE HELPERS & TEMPLATE ROUND BUILDERS
 * ============================================================================ */

function generateRecordId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `rec-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function calculateAccuracy(correctCount: number, attempts: number): number {
  if (attempts <= 0) return 0;
  return Math.round((correctCount / attempts) * 100);
}

function calculateStars(accuracy: number): number {
  if (accuracy >= 90) return 3;
  if (accuracy >= 60) return 2;
  return 1;
}

function generateCountingChoices(targetCount: number): number[] {
  const choices = new Set<number>([targetCount]);
  const offsets = [-2, -1, 1, 2, 3, -3];
  for (const offset of offsets) {
    if (choices.size >= 4) break;
    const candidate = targetCount + offset;
    if (candidate >= 1 && candidate <= 20) {
      choices.add(candidate);
    }
  }
  return Array.from(choices).sort((a, b) => a - b);
}


/**
 * Converts any teacher-created `Activity` into playable rounds using its
 * reusable format template.
 */
function buildRoundsFromActivity(activity: Activity): ActivityRound[] {
  if (activity.format === 'matching') {
    const options = (activity.options ?? []).slice(0, 4);
    const promptText = activity.prompt?.trim() || activity.title;
    return [
      {
        kind: 'matching',
        id: `${activity.id}-round-1`,
        promptText,
        promptEmoji: activity.promptEmoji,
        spokenText: promptText,
        options,
        correctId: activity.correctAnswer ?? '',
      },
    ];
  }

  if (activity.format === 'counting') {
    const targetCount = Math.max(
      1,
      Math.min(20, Math.round(activity.targetCount ?? 1))
    );
    const itemEmoji = activity.itemEmoji || activity.promptEmoji || '⭐';
    const itemLabel = activity.itemLabel?.trim() || 'items';
    const promptText =
      activity.prompt?.trim() || `How many ${itemLabel}?`;
    const provided = Array.isArray(activity.numberOptions)
      ? activity.numberOptions.filter((n) => Number.isFinite(n) && n >= 0)
      : [];
    const options =
      provided.length >= 2
        ? Array.from(new Set([...provided, targetCount]))
          .slice(0, 4)
          .sort((a, b) => a - b)
        : generateCountingChoices(targetCount);

    return [
      {
        kind: 'counting',
        id: `${activity.id}-round-1`,
        promptText,
        itemEmoji,
        itemLabel,
        targetCount,
        spokenText: promptText,
        options,
        correctId: String(targetCount),
      },
    ];
  }

  // sorting template: 2 category buckets, one item per round
  const [catA, catB] = activity.categories ?? [
    { id: 'group-a', label: 'Group A' },
    { id: 'group-b', label: 'Group B' },
  ];
  const categories: [SortingCategoryView, SortingCategoryView] = [
    { ...catA, accentClass: SORTING_BUCKET_STYLES[0] },
    { ...catB, accentClass: SORTING_BUCKET_STYLES[1] },
  ];
  const promptText = activity.prompt?.trim() || 'Where does this belong?';

  return (activity.items ?? []).map((item, idx) => ({
    kind: 'sorting',
    id: `${activity.id}-item-${item.id}-${idx}`,
    promptText,
    itemEmoji: item.emoji,
    itemLabel: item.label,
    spokenText: `Where does ${item.label.toLowerCase()} belong? ${catA.label} or ${catB.label}?`,
    categories,
    correctId: item.categoryId,
  }));
}

function evaluateRoundAnswer(round: ActivityRound, answerId: string): boolean {
  return round.correctId === answerId;
}

function getActivityCountBadge(activity: Activity): string {
  if (activity.format === 'sorting') {
    const count = activity.items?.length ?? 0;
    return `${count} ${count === 1 ? 'item' : 'items'}`;
  }
  return '1 round';
}

/* ============================================================================
 * 4. OFFLINE-FIRST DATA ADAPTERS & NETWORK HOOK
 * ============================================================================ */

function writeActivitiesToLocalStorage(activities: Activity[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(
      STORAGE_KEYS.activities,
      JSON.stringify(activities)
    );
  } catch {
    // Never crash on quota or restricted storage
  }
}

function subscribeOnlineStatus(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => { };
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function useOnlineStatus(): boolean {
  return useSyncExternalStore(
    subscribeOnlineStatus,
    () => (typeof navigator !== 'undefined' ? navigator.onLine : true),
    () => true
  );
}

/* ============================================================================
 * 5. OFFLINE AUDIO & SPEECH HELPERS
 * ============================================================================ */

let sharedAudioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => { });
  }
  return sharedAudioCtx;
}

function playFeedbackTone(
  type: 'correct' | 'wrong' | 'win' | 'tap',
  enabled: boolean
): void {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const now = ctx.currentTime;
    const playNote = (
      freq: number,
      startOffset: number,
      duration: number,
      gainLevel: number,
      wave: OscillatorType = 'sine'
    ) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(freq, now + startOffset);
      gain.gain.setValueAtTime(0.001, now + startOffset);
      gain.gain.linearRampToValueAtTime(gainLevel, now + startOffset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + startOffset + duration);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + startOffset);
      osc.stop(now + startOffset + duration + 0.02);
    };

    if (type === 'tap') {
      playNote(520, 0, 0.08, 0.08, 'sine');
    } else if (type === 'correct') {
      playNote(523.25, 0, 0.16, 0.14, 'triangle');
      playNote(659.25, 0.1, 0.18, 0.14, 'triangle');
      playNote(783.99, 0.2, 0.28, 0.14, 'triangle');
    } else if (type === 'wrong') {
      playNote(320, 0, 0.14, 0.09, 'sine');
      playNote(260, 0.12, 0.2, 0.08, 'sine');
    } else if (type === 'win') {
      playNote(523.25, 0, 0.16, 0.14, 'triangle');
      playNote(659.25, 0.12, 0.16, 0.14, 'triangle');
      playNote(783.99, 0.24, 0.18, 0.14, 'triangle');
      playNote(1046.5, 0.36, 0.45, 0.16, 'triangle');
    }
  } catch {
    // Ignore audio errors on restricted devices
  }
}

function speakPrompt(text: string, enabled: boolean): void {
  if (
    !enabled ||
    typeof window === 'undefined' ||
    !('speechSynthesis' in window)
  ) {
    return;
  }
  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.rate = 0.9;
    utterance.pitch = 1.05;
    utterance.lang = 'en-US';
    window.speechSynthesis.speak(utterance);
  } catch {
    // Safe no-op if speech synthesis is unavailable
  }
}

/* ============================================================================
 * 6. MODULAR UI SUB-COMPONENTS
 * ============================================================================ */

function StudentAvatarVisual({
  avatarUrl,
  name,
  sizeClass = 'text-5xl',
}: {
  avatarUrl: string;
  name: string;
  sizeClass?: string;
}) {
  const isImageUrl =
    avatarUrl.startsWith('/') ||
    avatarUrl.startsWith('http://') ||
    avatarUrl.startsWith('https://');

  if (isImageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        className={`${sizeClass === 'text-7xl' ? 'size-24' : 'size-14'} rounded-2xl object-cover border-2 border-white shadow-sm`}
      />
    );
  }

  return (
    <span aria-hidden="true" className={`leading-none select-none ${sizeClass}`}>
      {avatarUrl}
    </span>
  );
}

function StatusHeader({
  student,
  onLogout,
  onSwitchStudent,
  onBackToMenu,
  showBackButton,
  soundEnabled,
  onToggleSound,
  isOnline,
}: {
  student: Student | null;
  onLogout: () => void;
  onSwitchStudent: () => void;
  onBackToMenu: () => void;
  showBackButton: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isOnline: boolean;
}) {
  return (
    <header className="w-full max-w-4xl mx-auto px-4 pt-4 pb-2">
      <div className="flex flex-wrap items-center justify-between gap-3 bg-white border-2 border-slate-200 rounded-3xl px-4 py-3 shadow-sm">
        <div className="flex items-center gap-3 min-w-0">
          {showBackButton ? (
            <button
              type="button"
              onClick={onBackToMenu}
              className="min-h-16 px-5 rounded-2xl bg-slate-100 border-2 border-slate-300 text-slate-900 font-bold text-lg shadow-[0_4px_0_0_#cbd5e1] active:translate-y-1 active:shadow-none hover:bg-slate-200 transition flex items-center gap-2 cursor-pointer"
              aria-label="Back to activities menu"
            >
              <span aria-hidden="true" className="text-2xl">
                ⬅️
              </span>
              <span>Back</span>
            </button>
          ) : (
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 border-2 border-indigo-300 text-2xl"
              >
                🎓
              </span>
              <div className="leading-tight">
                <p className="font-extrabold text-slate-900 text-base sm:text-lg">
                  PPDK USM
                </p>
                <p className="text-xs font-semibold text-slate-600">
                  Play &amp; Learn
                </p>
              </div>
            </div>
          )}

          {student && (
            <button
              type="button"
              onClick={onSwitchStudent}
              className="min-h-16 px-4 rounded-2xl bg-indigo-50 border-2 border-indigo-300 hover:bg-indigo-100 text-slate-900 flex items-center gap-2.5 transition cursor-pointer"
              title="Tap to switch student"
              aria-label={`Active student ${student.name}, ${student.totalStars} stars. Tap to switch student.`}
            >
              <StudentAvatarVisual
                avatarUrl={student.avatarUrl}
                name={student.name}
                sizeClass="text-3xl"
              />
              <div className="text-left leading-tight">
                <p className="font-extrabold text-base text-slate-900">
                  {student.name}
                </p>
                <p className="text-sm font-bold text-amber-700">
                  ⭐ {student.totalStars}
                </p>
              </div>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:flex flex-col items-end gap-1">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${isOnline
                ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                : 'bg-amber-50 border-amber-400 text-amber-900'
                }`}
              role="status"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
              />
              {isOnline ? 'Online' : 'Offline Mode'}
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleSound}
            aria-pressed={soundEnabled}
            aria-label={soundEnabled ? 'Turn sound off' : 'Turn sound on'}
            className={`min-h-16 min-w-16 px-4 rounded-2xl border-2 font-bold text-base flex items-center gap-2 transition cursor-pointer ${soundEnabled
              ? 'bg-teal-50 border-teal-400 text-teal-950 shadow-[0_4px_0_0_#2dd4bf] active:translate-y-1 active:shadow-none'
              : 'bg-slate-100 border-slate-300 text-slate-600 shadow-[0_4px_0_0_#cbd5e1] active:translate-y-1 active:shadow-none'
              }`}
          >
            <span aria-hidden="true" className="text-2xl">
              {soundEnabled ? '🔊' : '🔇'}
            </span>
            <span className="hidden md:inline">
              {soundEnabled ? 'Sound On' : 'Muted'}
            </span>
          </button>

          <button
            type="button"
            onClick={onLogout}
            aria-label={student ? 'Log out' : 'Back to Home'}
            className="min-h-16 rounded-2xl border-2 border-rose-300 bg-rose-50 px-3 font-bold text-rose-900 transition hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          >
            <span aria-hidden="true" className="mr-1">
              ↪
            </span>
            <span>{student ? 'Log out' : 'Back to Home'}</span>
          </button>
        </div>
      </div>

      <div className="flex sm:hidden items-center justify-center gap-2 mt-2">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${isOnline
            ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
            : 'bg-amber-50 border-amber-400 text-amber-900'
            }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${isOnline ? 'bg-emerald-500' : 'bg-amber-500'
              }`}
          />
          {isOnline ? 'Online' : 'Offline Mode'}
        </span>
      </div>
    </header>
  );
}

const pictureColors = [
  'border-violet-300 bg-violet-50', 'border-teal-300 bg-teal-50',
  'border-amber-300 bg-amber-50', 'border-pink-300 bg-pink-50',
];

function shuffledPictures(students: Student[]) {
  const choices = Array.from(new Set(students.map(student => student.avatarUrl)));
  for (let i = choices.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return choices;
}

function StudentAvatarPicker({ students, onSelect, problem }: {
  problem: string;
  students: Student[];
  onSelect: (student: Student) => void;
}) {
  const [name, setName] = useState('');
  const [choices, setChoices] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const title = useRef<HTMLHeadingElement>(null);
  const input = useRef<HTMLInputElement>(null);

  function choose(avatarUrl: string) {
    try {
      const match = verifyPicture(name, avatarUrl);
      if (match) {
        onSelect(match);
        return;
      }
      setError('Oops! Try again.');
      setChoices(shuffledPictures(students));
    } catch {
      setError('Pictures could not be opened. Ask your teacher for help.');
    }
  }

  return (
    <section aria-labelledby="avatar-picker-title"
      className="mx-auto flex w-full max-w-4xl flex-1 flex-col justify-center px-4 py-8">
      <div className="rounded-[2rem] border-4 border-indigo-200 bg-white p-5 text-center shadow-sm sm:p-10">
        <h1 id="avatar-picker-title" ref={title} tabIndex={-1} className="text-3xl font-extrabold text-slate-900 sm:text-4xl">
          {choices ? 'Tap Your Picture!' : 'What is your name?'}
        </h1>
        {problem && <p role="alert" className="mt-5 rounded-xl bg-amber-50 p-4 text-lg font-bold text-amber-950">{problem}</p>}
        {students.length && !choices ? (
          <form className="mx-auto mt-8 flex max-w-md flex-col gap-5" onSubmit={event => {
            event.preventDefault();
            if (!name.trim()) return;
            setChoices(shuffledPictures(students));
            title.current?.focus();
          }}>
            <input ref={input} type="text" value={name} aria-labelledby="avatar-picker-title"
              autoComplete="off" spellCheck={false} enterKeyHint="next" maxLength={150}
              onChange={event => setName(event.target.value)}
              className="min-h-20 w-full rounded-2xl border-4 border-indigo-300 bg-indigo-50 px-4 text-center text-3xl font-bold focus:outline-4 focus:outline-indigo-800" />
            <button type="submit" disabled={!name.trim()}
              className="min-h-16 rounded-2xl bg-indigo-700 text-2xl font-bold text-white hover:bg-indigo-800 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-indigo-800 disabled:bg-slate-500">
              Continue
            </button>
          </form>
        ) : choices && students.length ? (
          <>
            <p role="alert" className="my-4 min-h-8 text-2xl font-bold text-rose-800">{error}</p>
            <div className="flex flex-wrap justify-center gap-4 sm:gap-6">
              {choices.map((avatarUrl, index) => (
                <button key={avatarUrl} type="button" onClick={() => choose(avatarUrl)}
                  className={`${pictureColors[index % pictureColors.length]} flex min-h-44 w-[calc(50%-0.5rem)] flex-col items-center justify-center gap-4 rounded-3xl border-4 p-3 text-2xl font-extrabold text-indigo-950 shadow-[0_6px_0_#c7d2fe] hover:border-indigo-500 focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-indigo-800 active:translate-y-1 active:bg-indigo-200 active:shadow-none sm:w-56`}>
                  <span role="img" aria-label={/^(https?:\/\/|\/)/.test(avatarUrl) ? `Picture ${index + 1}` : avatarUrl}>
                    <StudentAvatarVisual avatarUrl={avatarUrl} name="" sizeClass="text-7xl" />
                  </span>
                </button>
              ))}
            </div>
            <button type="button" className="mt-8 min-h-16 rounded-2xl border-2 border-indigo-600 px-10 text-xl font-bold text-indigo-900 hover:bg-indigo-50 focus-visible:outline-4 focus-visible:outline-indigo-800"
              onClick={() => {
                setChoices(null);
                setError('');
                requestAnimationFrame(() => input.current?.focus());
              }}>
              ← Back
            </button>
          </>
        ) : (
          <div className="mt-6 rounded-2xl bg-indigo-50 p-6">
            {!problem && <p role="status" className="text-xl font-bold text-slate-800">No pictures yet. Ask your teacher for help.</p>}
            <Link href="/" className="mt-5 inline-flex min-h-14 items-center rounded-xl bg-indigo-700 px-6 font-bold text-white focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-indigo-800">
              Back to Home
            </Link>
          </div>
        )}
      </div>
    </section>
  );
}

function ActivityMenu({
  student,
  activities,
  onStartActivity,
  onLoadSampleQuestions,
  onReloadActivities,
  hasConfiguredAssignments,
}: {
  student: Student;
  activities: Activity[];
  onStartActivity: (activity: Activity) => void;
  onLoadSampleQuestions: () => void;
  onReloadActivities: () => void;
  hasConfiguredAssignments: boolean;
}) {
  return (
    <section
      aria-labelledby="activity-menu-title"
      className="w-full max-w-4xl mx-auto px-4 py-6 flex-1 flex flex-col"
    >
      <div className="text-center mb-6 sm:mb-8">
        <h1
          id="activity-menu-title"
          className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-2"
        >
          Hi {student.name}! Pick a Game
        </h1>
        <p className="text-lg font-medium text-slate-600">
          {activities.length > 0
            ? 'Tap a big card to start playing!'
            : 'Waiting for teacher activities.'}
        </p>
      </div>

      {/* Empty State when no teacher-created activities exist yet */}
      {activities.length === 0 ? (
        <div className="bg-white border-4 border-dashed border-slate-300 rounded-[2rem] p-8 sm:p-12 text-center shadow-sm flex flex-col items-center justify-center gap-4">
          <div
            aria-hidden="true"
            className="h-24 w-24 rounded-3xl bg-slate-100 border-2 border-slate-200 flex items-center justify-center text-6xl"
          >
            📭
          </div>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900">
            {hasConfiguredAssignments ? 'No Games Right Now' : 'No Questions Yet'}
          </h2>
          <p className="text-base sm:text-lg font-medium text-slate-600 max-w-md">
            {hasConfiguredAssignments
              ? 'Your teacher has not picked any games for you yet. Ask your teacher to choose one.'
              : cloudEnabled ? 'Ask your teacher for help.'
              : 'No activities are available yet. You can load sample questions to try the game templates.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
            {!hasConfiguredAssignments && !cloudEnabled && (
              <button
                type="button"
                onClick={onLoadSampleQuestions}
                className="min-h-16 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-700 border-2 border-indigo-700 text-white font-extrabold text-lg shadow-[0_6px_0_0_#4338ca] active:translate-y-1 active:shadow-none transition cursor-pointer"
              >
                ✨ Load Sample Questions
              </button>
            )}
            <button
              type="button"
              onClick={onReloadActivities}
              className="min-h-16 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 border-2 border-slate-300 text-slate-800 font-bold text-base transition cursor-pointer"
            >
              🔄 Refresh
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5 sm:gap-6">
          {activities.map((activity) => {
            const theme = FORMAT_THEMES[activity.format];
            const cardEmoji =
              activity.format === 'counting'
                ? activity.itemEmoji || activity.promptEmoji || theme.emoji
                : activity.promptEmoji || theme.emoji;
            const domainText = DOMAIN_LABELS[activity.domain] ?? activity.domain;

            return (
              <button
                key={activity.id}
                type="button"
                onClick={() => onStartActivity(activity)}
                className={`min-h-64 rounded-[2rem] border-4 p-6 text-left flex flex-col items-center text-center justify-between gap-4 transition cursor-pointer active:translate-y-1.5 active:shadow-none ${theme.cardClass}`}
              >
                <div className="flex flex-col items-center gap-3 w-full">
                  <div className="flex flex-wrap items-center justify-center gap-1.5">
                    <span
                      className={`px-3 py-1 rounded-full text-xs font-extrabold uppercase tracking-wide ${theme.badgeClass}`}
                    >
                      {theme.label}
                    </span>
                    <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-white/80 text-slate-800">
                      {domainText}
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className={`h-24 w-24 rounded-3xl border-2 flex items-center justify-center text-6xl ${theme.iconBgClass}`}
                  >
                    {cardEmoji}
                  </div>
                  <h2 className="text-2xl font-extrabold">{activity.title}</h2>
                  <p className="text-sm font-semibold opacity-85">
                    {activity.description ||
                      `Play this ${theme.label.toLowerCase()} activity.`}
                  </p>
                  <span className="text-xs font-bold opacity-75">
                    {getActivityCountBadge(activity)}
                  </span>
                </div>

                <div
                  className={`w-full min-h-16 rounded-2xl font-extrabold text-xl flex items-center justify-center gap-2 ${theme.playButtonClass}`}
                >
                  <span>Play</span>
                  <span aria-hidden="true">▶️</span>
                </div>
              </button>
            );
          })}
        </div>
      )}

    </section>
  );
}

function RoundProgressBar({
  activityTitle,
  currentRound,
  totalRounds,
  attempts,
  feedback,
  spokenText,
  onReplayAudio,
}: {
  activityTitle: string;
  currentRound: number;
  totalRounds: number;
  attempts: number;
  feedback: FeedbackState;
  spokenText: string;
  onReplayAudio: (text: string) => void;
}) {
  return (
    <div className="mb-5">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div className="flex items-center gap-3">
          <span className="text-lg font-extrabold text-slate-900">
            {activityTitle}
          </span>
          <span className="px-3 py-1 rounded-full bg-slate-200 text-slate-800 font-bold text-sm">
            Round {currentRound + 1} of {totalRounds}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <span className="px-3 py-1 rounded-full bg-white border border-slate-300 text-slate-700 font-bold text-sm">
            Tries: {attempts}
          </span>
          {feedback.feedbackTimeMs !== null && (
            <span
              className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs"
              title="Elapsed time from tap to the next frame after feedback appears"
            >
              ⚡ {feedback.feedbackTimeMs.toFixed(1)} ms
            </span>
          )}
          <button
            type="button"
            onClick={() => onReplayAudio(spokenText)}
            className="min-h-12 px-4 rounded-xl bg-indigo-100 border-2 border-indigo-300 text-indigo-950 font-bold text-sm hover:bg-indigo-200 flex items-center gap-1.5 cursor-pointer"
            aria-label="Hear the question again"
          >
            <span aria-hidden="true" className="text-lg">
              🔈
            </span>
            <span>Hear</span>
          </button>
        </div>
      </div>

      {/* Dynamic progress bar matching any number of rounds */}
      <div className="flex gap-2.5" aria-hidden="true">
        {Array.from({ length: totalRounds }).map((_, idx) => {
          const isDone = idx < currentRound;
          const isActive = idx === currentRound;
          return (
            <div
              key={idx}
              className={`flex-1 h-4 rounded-full border-2 transition-all duration-300 ${isDone
                ? 'bg-emerald-500 border-emerald-600'
                : isActive
                  ? 'bg-indigo-400 border-indigo-500'
                  : 'bg-slate-200 border-slate-300'
                }`}
            />
          );
        })}
      </div>

      <div
        role="status"
        aria-live="polite"
        className={`mt-4 min-h-16 rounded-2xl border-2 px-5 py-3 flex items-center justify-center gap-3 text-xl sm:text-2xl font-extrabold transition-all ${feedback.status === 'correct'
          ? 'bg-emerald-100 border-emerald-500 text-emerald-950 ppdk-pop'
          : feedback.status === 'wrong'
            ? 'bg-amber-100 border-amber-500 text-amber-950 ppdk-shake'
            : 'bg-white border-slate-200 text-slate-600'
          }`}
      >
        {feedback.status === 'correct' && (
          <>
            <span aria-hidden="true" className="text-3xl">
              🎉
            </span>
            <span>{feedback.message}</span>
          </>
        )}
        {feedback.status === 'wrong' && (
          <>
            <span aria-hidden="true" className="text-3xl">
              💛
            </span>
            <span>{feedback.message}</span>
          </>
        )}
        {feedback.status === 'idle' && (
          <span className="text-lg font-bold">Tap your answer below!</span>
        )}
      </div>
    </div>
  );
}

/**
 * Reusable Template 1: `matching`
 * Renders teacher's `prompt` (with optional `promptEmoji`) and 2–4 option buttons.
 */
function MatchingActivityView({
  round,
  feedback,
  triedWrongIds,
  locked,
  onSelectAnswer,
}: {
  round: MatchingRound;
  feedback: FeedbackState;
  triedWrongIds: string[];
  locked: boolean;
  onSelectAnswer: (answerId: string) => void;
}) {
  const gridColsClass =
    round.options.length === 3
      ? 'grid-cols-1 sm:grid-cols-3'
      : 'grid-cols-2';

  return (
    <div className="space-y-6">
      <div className="bg-sky-50 border-4 border-sky-300 rounded-3xl p-6 sm:p-8 text-center flex flex-col items-center gap-2">
        <p className="text-sm font-extrabold uppercase tracking-wider text-sky-800">
          Choose the matching answer
        </p>
        {round.promptEmoji && (
          <span aria-hidden="true" className="text-6xl leading-none select-none">
            {round.promptEmoji}
          </span>
        )}
        <p className="text-4xl sm:text-6xl font-black tracking-wide text-slate-900">
          {round.promptText}
        </p>
      </div>

      <div className={`grid ${gridColsClass} gap-4 sm:gap-5`}>
        {round.options.map((opt) => {
          const isCorrectSelected =
            feedback.status === 'correct' && feedback.selectedId === opt.id;
          const isWrongSelected =
            feedback.status === 'wrong' && feedback.selectedId === opt.id;
          const wasTriedWrong = triedWrongIds.includes(opt.id);

          let cardStyle =
            'bg-white border-slate-300 text-slate-900 shadow-[0_6px_0_0_#cbd5e1] hover:bg-sky-50 hover:border-sky-400';
          if (isCorrectSelected) {
            cardStyle =
              'bg-emerald-100 border-emerald-500 text-emerald-950 shadow-[0_6px_0_0_#10b981] ppdk-pop';
          } else if (isWrongSelected) {
            cardStyle =
              'bg-amber-100 border-amber-500 text-amber-950 shadow-[0_4px_0_0_#f59e0b] ppdk-shake';
          } else if (wasTriedWrong) {
            cardStyle =
              'bg-amber-50/70 border-amber-300 border-dashed text-slate-500 opacity-75';
          }

          return (
            <button
              key={opt.id}
              type="button"
              disabled={locked}
              onClick={() => onSelectAnswer(opt.id)}
              aria-label={`Choose ${opt.label}`}
              className={`min-h-36 sm:min-h-44 rounded-3xl border-4 p-4 flex flex-col items-center justify-center gap-2 transition cursor-pointer active:translate-y-1 active:shadow-none disabled:cursor-default ${cardStyle}`}
            >
              {opt.emoji && (
                <span
                  aria-hidden="true"
                  className="text-6xl sm:text-7xl leading-none select-none"
                >
                  {opt.emoji}
                </span>
              )}
              <span
                className={`font-extrabold text-center ${opt.emoji ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'
                  }`}
              >
                {opt.label}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Reusable Template 2: `counting`
 * Renders teacher's visual emoji repeated `targetCount` times with number buttons.
 */
function CountingActivityView({
  round,
  feedback,
  triedWrongIds,
  locked,
  onSelectAnswer,
  soundEnabled,
}: {
  round: CountingRound;
  feedback: FeedbackState;
  triedWrongIds: string[];
  locked: boolean;
  onSelectAnswer: (answerId: string) => void;
  soundEnabled: boolean;
}) {
  const [countedIndices, setCountedIndices] = useState<number[]>([]);

  const handleToggleItemCount = (idx: number) => {
    setCountedIndices((prev) => {
      if (prev.includes(idx)) {
        return prev.filter((item) => item !== idx);
      }
      playFeedbackTone('tap', soundEnabled);
      return [...prev, idx];
    });
  };

  return (
    <div className="space-y-6">
      <div className="bg-emerald-50 border-4 border-emerald-300 rounded-3xl p-5 sm:p-7 text-center">
        <p className="text-2xl sm:text-3xl font-extrabold text-slate-900 mb-4">
          {round.promptText}
        </p>

        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 min-h-32">
          {Array.from({ length: round.targetCount }).map((_, idx) => {
            const countOrder = countedIndices.indexOf(idx);
            const isCounted = countOrder !== -1;
            return (
              <button
                key={idx}
                type="button"
                onClick={() => handleToggleItemCount(idx)}
                aria-label={`${round.itemLabel} ${idx + 1}${isCounted ? `, counted ${countOrder + 1}` : ''
                  }`}
                className={`relative h-20 w-20 sm:h-24 sm:w-24 rounded-2xl border-2 flex items-center justify-center transition cursor-pointer ${isCounted
                  ? 'bg-emerald-200 border-emerald-500 scale-105'
                  : 'bg-white border-emerald-200 hover:border-emerald-400'
                  }`}
              >
                <span
                  aria-hidden="true"
                  className="text-5xl sm:text-6xl leading-none select-none"
                >
                  {round.itemEmoji}
                </span>
                {isCounted && (
                  <span className="absolute -top-2.5 -right-2.5 h-8 w-8 rounded-full bg-emerald-600 text-white text-sm font-black flex items-center justify-center border-2 border-white shadow">
                    {countOrder + 1}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <p className="text-xs font-bold text-emerald-800 mt-4">
          Tip: Tap each picture to count together!
        </p>
      </div>

      <div
        className={`grid gap-4 ${round.options.length === 3
          ? 'grid-cols-3'
          : round.options.length === 2
            ? 'grid-cols-2'
            : 'grid-cols-2 sm:grid-cols-4'
          }`}
      >
        {round.options.map((num) => {
          const answerId = String(num);
          const isCorrectSelected =
            feedback.status === 'correct' && feedback.selectedId === answerId;
          const isWrongSelected =
            feedback.status === 'wrong' && feedback.selectedId === answerId;
          const wasTriedWrong = triedWrongIds.includes(answerId);

          let btnStyle =
            'bg-white border-slate-300 text-slate-900 shadow-[0_6px_0_0_#cbd5e1] hover:bg-emerald-50 hover:border-emerald-400';
          if (isCorrectSelected) {
            btnStyle =
              'bg-emerald-100 border-emerald-500 text-emerald-950 shadow-[0_6px_0_0_#10b981] ppdk-pop';
          } else if (isWrongSelected) {
            btnStyle =
              'bg-amber-100 border-amber-500 text-amber-950 shadow-[0_4px_0_0_#f59e0b] ppdk-shake';
          } else if (wasTriedWrong) {
            btnStyle =
              'bg-amber-50/70 border-amber-300 border-dashed text-slate-500 opacity-75';
          }

          return (
            <button
              key={num}
              type="button"
              disabled={locked}
              onClick={() => onSelectAnswer(answerId)}
              aria-label={`Number ${num}`}
              className={`min-h-24 sm:min-h-28 rounded-3xl border-4 text-5xl font-black flex items-center justify-center transition cursor-pointer active:translate-y-1 active:shadow-none disabled:cursor-default ${btnStyle}`}
            >
              {num}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Reusable Template 3: `sorting`
 * Renders teacher's 2 category buckets and sorts one item at a time.
 */
function SortingActivityView({
  round,
  feedback,
  triedWrongIds,
  locked,
  onSelectAnswer,
}: {
  round: SortingRound;
  feedback: FeedbackState;
  triedWrongIds: string[];
  locked: boolean;
  onSelectAnswer: (answerId: string) => void;
}) {
  return (
    <div className="space-y-6">
      <div className="bg-amber-50 border-4 border-amber-300 rounded-3xl p-6 sm:p-8 flex flex-col items-center justify-center gap-3">
        <p className="text-sm font-extrabold uppercase tracking-wider text-amber-900">
          {round.promptText}
        </p>
        <div className="h-32 w-32 sm:h-36 sm:w-36 rounded-3xl bg-white border-4 border-amber-200 flex items-center justify-center shadow-sm">
          <span
            aria-hidden="true"
            className="text-7xl sm:text-8xl leading-none select-none"
          >
            {round.itemEmoji}
          </span>
        </div>
        <p className="text-3xl font-extrabold text-slate-900">
          {round.itemLabel}
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
        {round.categories.map((cat) => {
          const isCorrectSelected =
            feedback.status === 'correct' && feedback.selectedId === cat.id;
          const isWrongSelected =
            feedback.status === 'wrong' && feedback.selectedId === cat.id;
          const wasTriedWrong = triedWrongIds.includes(cat.id);

          let boxStyle = cat.accentClass;
          if (isCorrectSelected) {
            boxStyle =
              'bg-emerald-100 border-emerald-500 text-emerald-950 shadow-[0_6px_0_0_#10b981] ppdk-pop';
          } else if (isWrongSelected) {
            boxStyle =
              'bg-amber-100 border-amber-500 text-amber-950 shadow-[0_4px_0_0_#f59e0b] ppdk-shake';
          } else if (wasTriedWrong) {
            boxStyle =
              'bg-amber-50/70 border-amber-300 border-dashed text-slate-500 opacity-75';
          }

          return (
            <button
              key={cat.id}
              type="button"
              disabled={locked}
              onClick={() => onSelectAnswer(cat.id)}
              aria-label={`Put in ${cat.label}`}
              className={`min-h-36 sm:min-h-40 rounded-3xl border-4 p-6 flex flex-col items-center justify-center gap-3 transition cursor-pointer active:translate-y-1 active:shadow-none disabled:cursor-default ${boxStyle}`}
            >
              {cat.emoji && (
                <span
                  aria-hidden="true"
                  className="text-6xl leading-none select-none"
                >
                  {cat.emoji}
                </span>
              )}
              <span className="text-3xl font-extrabold">{cat.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RewardPopupModal({
  summary,
  onPlayAgain,
  onChooseAnother,
}: {
  summary: SessionSummary;
  onPlayAgain: () => void;
  onChooseAnother: () => void;
}) {
  const { result, totalRounds } = summary;
  const heading =
    result.starsEarned === 3
      ? 'Superstar!'
      : result.starsEarned === 2
        ? 'Great Job!'
        : 'Good Try!';

  const subMessage =
    result.starsEarned === 3
      ? 'You got every answer right!'
      : result.starsEarned === 2
        ? totalRounds === 1
          ? 'Awesome work finishing this activity!'
          : `Awesome work finishing all ${totalRounds} rounds!`
        : 'You finished the game. Keep going!';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reward-modal-title"
    >
      <div className="w-full max-w-xl bg-white border-4 border-amber-400 rounded-[2rem] p-6 sm:p-8 text-center shadow-2xl ppdk-pop">
        <div
          className="flex items-center justify-center gap-3 mb-4"
          aria-label={`You earned ${result.starsEarned} out of 3 stars`}
        >
          {[1, 2, 3].map((starNumber) => {
            const earned = starNumber <= result.starsEarned;
            return (
              <span
                key={starNumber}
                aria-hidden="true"
                className={`text-6xl sm:text-7xl select-none transition-transform ${earned
                  ? 'ppdk-star-bounce drop-shadow-md'
                  : 'opacity-25 grayscale'
                  }`}
                style={{
                  animationDelay: earned ? `${(starNumber - 1) * 140}ms` : '0ms',
                }}
              >
                ⭐
              </span>
            );
          })}
        </div>

        <h2
          id="reward-modal-title"
          className="text-4xl font-black text-slate-900 mb-1"
        >
          {heading}
        </h2>
        <p className="text-lg font-semibold text-slate-600 mb-6">{subMessage}</p>

        <div className="grid grid-cols-3 gap-3 mb-5">
          <div className="rounded-2xl bg-emerald-50 border-2 border-emerald-200 p-3">
            <p className="text-2xl font-black text-emerald-900">
              {result.accuracy}%
            </p>
            <p className="text-xs font-bold text-emerald-800 uppercase">
              Accuracy
            </p>
          </div>
          <div className="rounded-2xl bg-sky-50 border-2 border-sky-200 p-3">
            <p className="text-2xl font-black text-sky-900">
              {result.completionTimeSec}s
            </p>
            <p className="text-xs font-bold text-sky-800 uppercase">Time</p>
          </div>
          <div className="rounded-2xl bg-violet-50 border-2 border-violet-200 p-3">
            <p className="text-2xl font-black text-violet-900">
              {result.attempts}
            </p>
            <p className="text-xs font-bold text-violet-800 uppercase">Tries</p>
          </div>
        </div>

        <div className="mb-6 flex justify-center">
          <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-50 border border-amber-300 text-amber-900 text-xs font-bold">
            ✓ Your work is saved!
          </span>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex-1 min-h-16 px-5 rounded-2xl bg-emerald-600 hover:bg-emerald-700 border-2 border-emerald-700 text-white font-extrabold text-lg sm:text-xl shadow-[0_6px_0_0_#047857] active:translate-y-1 active:shadow-none transition cursor-pointer"
          >
            🔄 Play Again
          </button>
          <button
            type="button"
            onClick={onChooseAnother}
            className="flex-1 min-h-16 px-5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 border-2 border-indigo-700 text-white font-extrabold text-lg sm:text-xl shadow-[0_6px_0_0_#4338ca] active:translate-y-1 active:shadow-none transition cursor-pointer"
          >
            🎮 Choose Another Activity
          </button>
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
 * 7. MAIN PAGE COMPONENT
 * ============================================================================ */

const INITIAL_FEEDBACK: FeedbackState = {
  status: 'idle',
  message: '',
  selectedId: null,
  feedbackTimeMs: null,
};

export default function StudentPage() {
  const router = useRouter();
  const isOnline = useOnlineStatus();

  const [students, setStudents] = useState<Student[]>([]);
  const [pictureProblem, setPictureProblem] = useState('');
  const [ready, setReady] = useState(false);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const [reload, setReload] = useState(0);

  // Template-driven activities loaded from `@/lib/data` or `localStorage`
  const [assignmentView, setAssignmentView] = useState<{
    studentId: string;
    activities: Activity[];
    hasConfiguredAssignments: boolean;
    error: string;
  } | null>(null);

  // Active gameplay state
  const [activeActivity, setActiveActivity] = useState<Activity | null>(null);
  const [rounds, setRounds] = useState<ActivityRound[]>([]);
  const [currentRoundIndex, setCurrentRoundIndex] = useState(0);

  // Metrics tracked per session
  const [attempts, setAttempts] = useState(0);
  const [correctCount, setCorrectCount] = useState(0);
  const startTimeRef = useRef<number>(0);

  // Instant gentle feedback state
  const [feedback, setFeedback] = useState<FeedbackState>(INITIAL_FEEDBACK);
  const feedbackStartedAtRef = useRef<number | null>(null);
  const [triedWrongIds, setTriedWrongIds] = useState<string[]>([]);
  const [isRoundLocked, setIsRoundLocked] = useState(false);

  // Reward popup & sound state
  const [sessionSummary, setSessionSummary] = useState<SessionSummary | null>(
    null
  );
  const [soundEnabled, setSoundEnabled] = useState(true);

  const advanceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPendingTimer = useCallback(() => {
    if (advanceTimerRef.current !== null) {
      clearTimeout(advanceTimerRef.current);
      advanceTimerRef.current = null;
    }
  }, []);

  // Picture selection is local. Never restore a previous learner or carry staff access into play.
  useEffect(() => {
    let cancelled = false;
    let signedOut = false;
    let warning = '';
    const refresh = () => {
      if (!signedOut || cancelled) return;
      try {
        const missing = cloudEnabled && !readDeviceRoster();
        setStudents(pictureStudents());
        setPictureProblem(missing ? 'Your teacher needs to set up pictures on this device.' : warning);
      } catch {
        setStudents([]);
        setPictureProblem('Saved pictures could not be opened. Ask your teacher to save them again.');
      }
    };
    const frame = requestAnimationFrame(async () => {
      try {
        await refreshBeforeSignOut();
      } catch (error) {
        warning = error instanceof Error && 'code' in error && error.code === 'permission-denied'
          ? 'Permission to refresh pictures was denied. Ask your teacher for help.'
          : 'Could not update pictures. Using saved pictures.';
      }
      try {
        await logout();
        signedOut = true;
        refresh();
      } catch {
        if (!cancelled) {
          setStudents([]);
          setPictureProblem('Could not finish signing out. Ask your teacher for help.');
        }
      }
      if (!cancelled) setReady(true);
    });
    const unsubscribe = subscribeToTeacherDashboard(refresh);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      unsubscribe();
      clearPendingTimer();
    };
  }, [clearPendingTimer]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  useEffect(() => {
    if (!selectedStudentId) return;
    const refreshAssignments = () => {
      try {
        const availableActivities = readDeviceRoster()?.activities;
        const selection = getStudentActivities(
          selectedStudentId,
          availableActivities
        );
        setAssignmentView({
          studentId: selectedStudentId,
          activities: selection.activities,
          hasConfiguredAssignments: selection.hasConfiguredAssignments,
          error: '',
        });
      } catch {
        setAssignmentView({
          studentId: selectedStudentId,
          activities: [],
          hasConfiguredAssignments: true,
          error: 'Ask your teacher for help.',
        });
      }
    };

    const frameId = window.requestAnimationFrame(refreshAssignments);
    const unsubscribe = subscribeToTeacherDashboard(refreshAssignments);
    return () => {
      window.cancelAnimationFrame(frameId);
      unsubscribe();
    };
  }, [selectedStudentId, reload]);

  useEffect(() => {
    if (
      feedback.status === 'idle' ||
      feedback.feedbackTimeMs !== null ||
      feedbackStartedAtRef.current === null
    ) {
      return;
    }

    const frameId = window.requestAnimationFrame(() => {
      const startedAt = feedbackStartedAtRef.current;
      if (startedAt === null) return;
      feedbackStartedAtRef.current = null;
      const feedbackTimeMs = Math.max(0, performance.now() - startedAt);
      setFeedback((current) =>
        current.feedbackTimeMs === null
          ? { ...current, feedbackTimeMs }
          : current
      );
    });

    return () => window.cancelAnimationFrame(frameId);
  }, [feedback.feedbackTimeMs, feedback.message, feedback.status]);

  const assignedActivities =
    assignmentView?.studentId === selectedStudentId
      ? assignmentView.activities
      : [];
  const assignmentError =
    assignmentView?.studentId === selectedStudentId
      ? assignmentView.error
      : '';
  const hasConfiguredAssignments =
    assignmentView?.studentId === selectedStudentId
      ? assignmentView.hasConfiguredAssignments
      : false;

  const currentRound = rounds[currentRoundIndex] ?? null;

  const handleLoadSampleQuestions = useCallback(() => {
    playFeedbackTone('tap', soundEnabled);
    writeActivitiesToLocalStorage(DEMO_SAMPLE_ACTIVITIES);
    setReload(n => n + 1);
  }, [soundEnabled]);

  const handleSelectStudent = useCallback(
    (student: Student) => {
      playFeedbackTone('tap', soundEnabled);
      setSelectedStudentId(student.id);
      speakPrompt(`Hello ${student.name}! Pick a game to play.`, soundEnabled);
    },
    [soundEnabled]
  );

  const handleSwitchStudent = useCallback(() => {
    clearPendingTimer();
    setActiveActivity(null);
    setRounds([]);
    setSessionSummary(null);
    setFeedback(INITIAL_FEEDBACK);
    setTriedWrongIds([]);
    setIsRoundLocked(false);
    setSelectedStudentId(null);
    setAssignmentView(null);
    setCurrentRoundIndex(0);
    setAttempts(0);
    setCorrectCount(0);
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
  }, [clearPendingTimer]);

  useEffect(() => {
    if (!selectedStudentId || selectedStudent) return;
    clearPendingTimer();
    const frame = requestAnimationFrame(handleSwitchStudent);
    return () => cancelAnimationFrame(frame);
  }, [selectedStudentId, selectedStudent, clearPendingTimer, handleSwitchStudent]);

  const handleLogout = useCallback(() => {
    if (selectedStudentId) handleSwitchStudent();
    else router.replace('/');
  }, [handleSwitchStudent, router, selectedStudentId]);

  const handleBackToMenu = useCallback(() => {
    clearPendingTimer();
    playFeedbackTone('tap', soundEnabled);
    setActiveActivity(null);
    setRounds([]);
    setCurrentRoundIndex(0);
    setAttempts(0);
    setCorrectCount(0);
    setFeedback(INITIAL_FEEDBACK);
    setTriedWrongIds([]);
    setIsRoundLocked(false);
    setSessionSummary(null);
  }, [clearPendingTimer, soundEnabled]);

  const handleStartActivity = useCallback(
    (activity: Activity) => {
      const builtRounds = buildRoundsFromActivity(activity);
      if (builtRounds.length === 0) return;

      clearPendingTimer();
      playFeedbackTone('tap', soundEnabled);

      setActiveActivity(activity);
      setRounds(builtRounds);
      setCurrentRoundIndex(0);
      setAttempts(0);
      setCorrectCount(0);
      setFeedback(INITIAL_FEEDBACK);
      setTriedWrongIds([]);
      setIsRoundLocked(false);
      setSessionSummary(null);
      startTimeRef.current = Date.now();

      speakPrompt(builtRounds[0].spokenText, soundEnabled);
    },
    [clearPendingTimer, soundEnabled]
  );

  const handleReplayAudio = useCallback((text: string) => {
    speakPrompt(text, true);
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (
        !next &&
        typeof window !== 'undefined' &&
        'speechSynthesis' in window
      ) {
        window.speechSynthesis.cancel();
      }
      return next;
    });
  }, []);

  // Measures the tap to the next frame after the feedback state is committed.
  const handleSelectAnswer = useCallback(
    (answerId: string) => {
      if (
        isRoundLocked ||
        !activeActivity ||
        !currentRound ||
        !selectedStudent
      ) {
        return;
      }

      feedbackStartedAtRef.current = performance.now();
      const isCorrect = evaluateRoundAnswer(currentRound, answerId);

      const nextAttempts = attempts + 1;
      setAttempts(nextAttempts);

      if (!isCorrect) {
        playFeedbackTone('wrong', soundEnabled);
        const msg =
          ENCOURAGING_WRONG[(nextAttempts - 1) % ENCOURAGING_WRONG.length];
        setFeedback({
          status: 'wrong',
          message: msg,
          selectedId: answerId,
          feedbackTimeMs: null,
        });
        setTriedWrongIds((prev) =>
          prev.includes(answerId) ? prev : [...prev, answerId]
        );
        return;
      }

      const nextCorrect = correctCount + 1;
      setCorrectCount(nextCorrect);
      setIsRoundLocked(true);

      playFeedbackTone('correct', soundEnabled);
      const cheerMsg =
        ENCOURAGING_CORRECT[(nextCorrect - 1) % ENCOURAGING_CORRECT.length];
      setFeedback({
        status: 'correct',
        message: cheerMsg,
        selectedId: answerId,
        feedbackTimeMs: null,
      });

      const isFinalRound = currentRoundIndex >= rounds.length - 1;

      clearPendingTimer();
      advanceTimerRef.current = setTimeout(() => {
        if (!isFinalRound) {
          const nextIdx = currentRoundIndex + 1;
          setCurrentRoundIndex(nextIdx);
          setFeedback(INITIAL_FEEDBACK);
          setTriedWrongIds([]);
          setIsRoundLocked(false);
          const nextRound = rounds[nextIdx];
          if (nextRound) {
            speakPrompt(nextRound.spokenText, soundEnabled);
          }
          return;
        }

        const completionTimeSec = Math.max(
          1,
          Math.round((Date.now() - startTimeRef.current) / 1000)
        );
        const accuracy = calculateAccuracy(nextCorrect, nextAttempts);
        const starsEarned = calculateStars(accuracy);

        const result: ActivityResult = {
          recordId: generateRecordId(),
          studentId: selectedStudent.id,
          activityId: activeActivity.id,
          attempts: nextAttempts,
          accuracy,
          completionTimeSec,
          starsEarned,
          syncStatus: 'PENDING',
          createdAt: new Date().toISOString(),
        };

        try {
          if (!pictureStudents().some(s => s.id === result.studentId)) {
            handleSwitchStudent();
            return;
          }
          if (!dataModule.saveResult(result, 'local')) return;
        } catch {
          setCorrectCount(correctCount);
          setAttempts(attempts);
          setFeedback({ status: 'wrong', message: 'Unable to save. Ask a teacher and try again.',
            selectedId: null, feedbackTimeMs: null });
          setIsRoundLocked(false);
          return;
        }

        const updatedStars = selectedStudent.totalStars + starsEarned;
        try {
          dataModule.setStudentStarTotal(selectedStudent.id, updatedStars);
        } catch {
          // The saved result still contains the earned stars.
        }
        setStudents((prev) =>
          prev.map((stu) =>
            stu.id === selectedStudent.id
              ? { ...stu, totalStars: updatedStars }
              : stu
          )
        );

        playFeedbackTone('win', soundEnabled);
        speakPrompt(
          `Hooray ${selectedStudent.name}! You earned ${starsEarned} ${starsEarned === 1 ? 'star' : 'stars'
          }!`,
          soundEnabled
        );

        setSessionSummary({
          result,
          activity: activeActivity,
          correctCount: nextCorrect,
          totalRounds: rounds.length,
        });
      }, 900);
    },
    [
      activeActivity,
      attempts,
      clearPendingTimer,
      correctCount,
      currentRound,
      currentRoundIndex,
      handleSwitchStudent,
      isRoundLocked,
      rounds,
      selectedStudent,
      soundEnabled,
    ]
  );

  return (
    <div className="min-h-screen w-full bg-[#F7F9FC] text-slate-900 flex flex-col font-sans">
      <style>{`
        @keyframes ppdkShake {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          50% { transform: translateX(6px); }
          75% { transform: translateX(-4px); }
        }
        @keyframes ppdkPop {
          0% { transform: scale(0.95); }
          60% { transform: scale(1.03); }
          100% { transform: scale(1); }
        }
        @keyframes ppdkStarBounce {
          0% { transform: scale(0.3) rotate(-15deg); opacity: 0; }
          60% { transform: scale(1.18) rotate(6deg); opacity: 1; }
          100% { transform: scale(1) rotate(0deg); opacity: 1; }
        }
        .ppdk-shake { animation: ppdkShake 0.32s ease-in-out; }
        .ppdk-pop { animation: ppdkPop 0.25s ease-out; }
        .ppdk-star-bounce { animation: ppdkStarBounce 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
        @media (prefers-reduced-motion: reduce) {
          .ppdk-shake, .ppdk-pop, .ppdk-star-bounce {
            animation: none !important;
          }
        }
      `}</style>

      <StatusHeader
        student={selectedStudent}
        onLogout={handleLogout}
        onSwitchStudent={handleSwitchStudent}
        onBackToMenu={handleBackToMenu}
        showBackButton={Boolean(activeActivity)}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        isOnline={isOnline}
      />

      <main className="flex-1 flex flex-col">
        {!ready ? (
          <p role="status" className="m-auto p-8 text-xl">Loading pictures…</p>
        ) : !selectedStudent ? (
          <StudentAvatarPicker key={JSON.stringify(students.map(s => [s.id, s.avatarUrl, s.name]))} problem={pictureProblem} students={students} onSelect={handleSelectStudent} />
        ) : !activeActivity || !currentRound ? (
          <>
            {assignmentView?.studentId !== selectedStudent.id ? (
              <p role="status" className="mx-auto mt-4 w-full max-w-4xl rounded-xl bg-indigo-50 p-4 text-indigo-900">
                Loading your activities…
              </p>
            ) : assignmentError ? (
              <p role="alert" className="mx-auto mt-4 w-full max-w-4xl rounded-xl bg-rose-50 p-4 text-rose-800">
                {assignmentError}
              </p>
            ) : (
              <ActivityMenu
                student={selectedStudent}
                activities={assignedActivities}
                onStartActivity={handleStartActivity}
                onLoadSampleQuestions={handleLoadSampleQuestions}
                onReloadActivities={() => setReload(n => n + 1)}
                hasConfiguredAssignments={hasConfiguredAssignments}
              />
            )}
          </>
        ) : (
          <section
            aria-label={activeActivity.title}
            className="w-full max-w-4xl mx-auto px-4 py-4 sm:py-6 flex-1"
          >
            <div className="bg-white border-4 border-slate-200 rounded-[2rem] p-5 sm:p-8 shadow-sm">
              <RoundProgressBar
                activityTitle={activeActivity.title}
                currentRound={currentRoundIndex}
                totalRounds={rounds.length}
                attempts={attempts}
                feedback={feedback}
                spokenText={currentRound.spokenText}
                onReplayAudio={handleReplayAudio}
              />

              {currentRound.kind === 'matching' && (
                <MatchingActivityView
                  key={currentRound.id}
                  round={currentRound}
                  feedback={feedback}
                  triedWrongIds={triedWrongIds}
                  locked={isRoundLocked}
                  onSelectAnswer={handleSelectAnswer}
                />
              )}

              {currentRound.kind === 'counting' && (
                <CountingActivityView
                  key={currentRound.id}
                  round={currentRound}
                  feedback={feedback}
                  triedWrongIds={triedWrongIds}
                  locked={isRoundLocked}
                  onSelectAnswer={handleSelectAnswer}
                  soundEnabled={soundEnabled}
                />
              )}

              {currentRound.kind === 'sorting' && (
                <SortingActivityView
                  key={currentRound.id}
                  round={currentRound}
                  feedback={feedback}
                  triedWrongIds={triedWrongIds}
                  locked={isRoundLocked}
                  onSelectAnswer={handleSelectAnswer}
                />
              )}
            </div>
          </section>
        )}
      </main>

      {selectedStudent && sessionSummary && (
        <RewardPopupModal
          summary={sessionSummary}
          onPlayAgain={() => handleStartActivity(sessionSummary.activity)}
          onChooseAnother={handleBackToMenu}
        />
      )}
    </div>
  );
}
