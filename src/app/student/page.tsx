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
  type FormEvent,
} from 'react';
import { cachedLearner, restoreLearner } from '@/lib/firestore';
import { logout, signInMessage } from '@/lib/firebase';
import { LinkGoogleAccount } from '../google-sign-in';
import * as dataModule from '@/lib/data';
import type { ActivityResult, Domain, Student } from '@/lib/data';
import {
  AUTHORIZED_STUDENTS_STORAGE_KEY,
  isPictureLoginAccessValid,
  readAuthorizedStudents,
} from '@/lib/student-profiles';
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
  savedVia: 'module' | 'localStorage';
}

type ActivitySource = 'module' | 'localStorage' | 'empty';

/* ============================================================================
 * 2. CONSTANTS, THEME MAP, MOCK STUDENTS & OPTIONAL DEMO SAMPLES
 * ============================================================================ */

const STORAGE_KEYS = {
  students: 'ppdk_students',
  activities: 'ppdk_activities',
  resultsQueue: 'ppdk_activity_results_queue',
  studentStars: 'ppdk_student_stars',
  selectedStudentId: 'ppdk_selected_student_id',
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
 * Reads active student profiles from `@/lib/data` (`getStudents()`),
 * which also overlays earned stars from `ppdk_student_stars`.
 */
function loadStudentsFromDataLayer(): Student[] {
  const mod = dataModule as { getStudents?: () => Student[] };
  if (typeof mod.getStudents !== 'function') return [];
  try {
    const loaded = mod.getStudents();
    return Array.isArray(loaded) ? loaded : [];
  } catch {
    return [];
  }
}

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

function isValidActivity(raw: unknown): raw is Activity {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Partial<Activity>;

  if (typeof item.id !== 'string' || !item.id.trim()) return false;
  if (typeof item.title !== 'string' || !item.title.trim()) return false;
  if (
    item.format !== 'matching' &&
    item.format !== 'counting' &&
    item.format !== 'sorting'
  ) {
    return false;
  }

  if (item.format === 'matching') {
    return (
      Array.isArray(item.options) &&
      item.options.length >= 2 &&
      item.options.length <= 4 &&
      typeof item.correctAnswer === 'string' &&
      item.options.some((opt) => opt.id === item.correctAnswer)
    );
  }

  if (item.format === 'counting') {
    return typeof item.targetCount === 'number' && item.targetCount >= 1;
  }

  // sorting
  return (
    Array.isArray(item.categories) &&
    item.categories.length === 2 &&
    Array.isArray(item.items) &&
    item.items.length >= 1
  );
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

function readActivitiesFromLocalStorage(): Activity[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.activities);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidActivity);
  } catch {
    return [];
  }
}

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

/**
 * Reads teacher-created `Activity` objects from `@/lib/data` first
 * (`getActivities()` or `activities` array), falling back to `localStorage`
 * if `@/lib/data` has none yet.
 */
function loadTeacherActivities(): {
  activities: Activity[];
  source: ActivitySource;
} {
  const mod = dataModule as {
    getActivities?: () => unknown;
    activities?: unknown;
  };

  if (typeof mod.getActivities === 'function') {
    try {
      const fromFn = mod.getActivities();
      if (Array.isArray(fromFn)) {
        const valid = fromFn.filter(isValidActivity);
        if (valid.length > 0) {
          return { activities: valid, source: 'module' };
        }
      }
    } catch {
      // Fall through to localStorage fallback
    }
  } else if (Array.isArray(mod.activities)) {
    const valid = mod.activities.filter(isValidActivity);
    if (valid.length > 0) {
      return { activities: valid, source: 'module' };
    }
  }

  const fromLocal = readActivitiesFromLocalStorage();
  if (fromLocal.length > 0) {
    return { activities: fromLocal, source: 'localStorage' };
  }

  return { activities: [], source: 'empty' };
}

function readLocalQueue(): ActivityResult[] {
  const learner = cachedLearner();
  return learner ? dataModule.getResultsByStudentId(learner.student.id) : dataModule.getResults();
}

function readStudentStarTotals(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.studentStars);
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, number>)
      : {};
  } catch {
    return {};
  }
}

function writeStudentStarTotal(studentId: string, totalStars: number): void {
  if (typeof window === 'undefined') return;
  try {
    const current = readStudentStarTotals();
    current[studentId] = totalStars;
    window.localStorage.setItem(
      STORAGE_KEYS.studentStars,
      JSON.stringify(current)
    );
  } catch {
    // Ignore storage errors gracefully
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
        className="h-14 w-14 rounded-2xl object-cover border-2 border-white shadow-sm"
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
  pendingCount,
}: {
  student: Student | null;
  onLogout: () => void;
  onSwitchStudent: () => void;
  onBackToMenu: () => void;
  showBackButton: boolean;
  soundEnabled: boolean;
  onToggleSound: () => void;
  isOnline: boolean;
  pendingCount: number;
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
            {pendingCount > 0 && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-indigo-50 border border-indigo-200 text-indigo-800">
                💾 {pendingCount} Pending
              </span>
            )}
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
            aria-label="Log out and return to sign in"
            className="min-h-16 rounded-2xl border-2 border-rose-300 bg-rose-50 px-3 font-bold text-rose-900 transition hover:bg-rose-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-rose-700"
          >
            <span aria-hidden="true" className="mr-1">
              ↪
            </span>
            <span>Log out</span>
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
        {pendingCount > 0 && (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-indigo-50 border border-indigo-200 text-indigo-800">
            💾 {pendingCount} Pending
          </span>
        )}
      </div>
    </header>
  );
}

function StudentAvatarPicker({
  students,
  activeStudentId,
  onSelect,
}: {
  students: Student[];
  activeStudentId: string | null;
  onSelect: (student: Student) => void;
}) {
  const [staffId, setStaffId] = useState('');
  const [isCodeAccepted, setIsCodeAccepted] = useState(false);
  const [codeError, setCodeError] = useState('');

  function handleAccessCodeSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!isPictureLoginAccessValid(staffId)) {
      setCodeError('That staff ID is not valid. Ask your teacher or administrator.');
      return;
    }

    setCodeError('');
    setIsCodeAccepted(true);
  }

  return (
    <section
      aria-labelledby="avatar-picker-title"
      className="w-full max-w-4xl mx-auto px-4 py-8 flex-1 flex flex-col justify-center"
    >
      <div className="bg-white border-4 border-indigo-200 rounded-[2rem] p-6 sm:p-10 shadow-sm text-center">
        <p className="inline-block px-4 py-1.5 rounded-full bg-indigo-100 text-indigo-900 font-bold text-sm mb-4">
          Student Login
        </p>
        <h1
          id="avatar-picker-title"
          className="text-3xl sm:text-4xl font-extrabold text-slate-900 mb-2"
        >
          {isCodeAccepted ? 'Tap Your Picture!' : 'Enter Your Access Code'}
        </h1>
        <p className="text-lg font-medium text-slate-600 mb-8">
          {isCodeAccepted
            ? 'Choose your picture to start playing.'
            : 'Enter a teacher or administrator ID to unlock picture login.'}
        </p>

        {!isCodeAccepted ? (
          <form
            onSubmit={handleAccessCodeSubmit}
            className="mx-auto max-w-xl rounded-2xl border-2 border-indigo-200 bg-indigo-50 p-6"
          >
            <label
              htmlFor="picture-login-access-code"
              className="mb-2 block text-left text-base font-bold text-slate-800"
            >
              Teacher or administrator ID
            </label>
            <input
              id="picture-login-access-code"
              value={staffId}
              onChange={(event) => setStaffId(event.target.value)}
              required
              autoComplete="off"
              autoCapitalize="characters"
              className="min-h-14 w-full rounded-xl border-2 border-slate-300 bg-white px-4 text-center font-mono text-lg font-bold uppercase tracking-widest outline-none focus:border-indigo-500 focus:ring-4 focus:ring-indigo-200"
              placeholder="Enter your staff ID"
            />
            <button
              type="submit"
              className="mt-4 min-h-14 w-full rounded-xl bg-indigo-600 px-5 py-3 text-lg font-bold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-700"
            >
              Unlock picture login
            </button>
            {codeError && (
              <p role="alert" className="mt-3 text-sm font-semibold text-rose-700">
                {codeError}
              </p>
            )}
          </form>
        ) : (
          students.length === 0 ? (
            <div className="mx-auto max-w-xl rounded-2xl border-2 border-dashed border-indigo-200 bg-indigo-50 p-6">
              <p className="text-lg font-bold text-slate-800">
                No picture profiles are registered yet.
              </p>
              <p className="mt-2 text-base text-slate-600">
                Create a student account using your teacher ID, then return
                here to choose your picture.
              </p>
              <Link
                href="/student/account"
                className="mt-5 inline-flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-5 py-3 font-bold text-white hover:bg-indigo-700"
              >
                Go to student account
              </Link>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-5">
              {students.map((student) => {
                const isSelected = student.id === activeStudentId;
                return (
                  <button
                    key={student.id}
                    type="button"
                    onClick={() => onSelect(student)}
                    className={`min-h-40 rounded-3xl border-4 p-5 flex flex-col items-center justify-center gap-3 transition cursor-pointer active:translate-y-1 active:shadow-none ${
                      isSelected
                        ? 'bg-indigo-100 border-indigo-500 shadow-[0_8px_0_0_#6366f1]'
                        : 'bg-slate-50 border-slate-300 hover:bg-indigo-50 hover:border-indigo-400 shadow-[0_8px_0_0_#cbd5e1]'
                    }`}
                    aria-label={`Select student ${student.name}, ${student.totalStars} stars`}
                  >
                    <StudentAvatarVisual
                      avatarUrl={student.avatarUrl}
                      name={student.name}
                      sizeClass="text-6xl"
                    />
                    <span className="text-2xl font-extrabold text-slate-900">
                      {student.name}
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-bold text-sm">
                      ⭐ {student.totalStars}
                    </span>
                  </button>
                );
              })}
            </div>
          )
        )}
      </div>
    </section>
  );
}

function ActivityMenu({
  student,
  activities,
  activitySource,
  onStartActivity,
  onLoadSampleQuestions,
  onClearLocalActivities,
  onReloadActivities,
  localQueue,
  hasConfiguredAssignments,
}: {
  student: Student;
  activities: Activity[];
  activitySource: ActivitySource;
  onStartActivity: (activity: Activity) => void;
  onLoadSampleQuestions: () => void;
  onClearLocalActivities: () => void;
  onReloadActivities: () => void;
  localQueue: ActivityResult[];
  hasConfiguredAssignments: boolean;
}) {
  const [showLogs, setShowLogs] = useState(false);
  const [syncInfo, setSyncInfo] = useState('');
  const [syncing, setSyncing] = useState(false);
  useEffect(() => {
    const feedback = (e: Event) => setSyncInfo((e as CustomEvent<string>).detail);
    window.addEventListener('ppdk-sync', feedback);
    return () => window.removeEventListener('ppdk-sync', feedback);
  }, []);

  async function retryResults() {
    setSyncing(true);
    try {
      const count = await dataModule.syncPendingRecords();
      setSyncInfo(count ? `${count} confirmed by Firestore.` : 'No pending results.');
    } catch (error) {
      setSyncInfo(error instanceof Error ? error.message : 'Sync failed. Please retry.');
    } finally {
      setSyncing(false);
    }
  }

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
              : 'No activities are available yet. You can load sample questions to try the game templates.'}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
            {!hasConfiguredAssignments && (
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

      {/* Collapsible demo inspector: offline PENDING queue + activity source controls */}
      <div className="mt-8 flex flex-col items-center">
        <button
          type="button"
          onClick={() => setShowLogs((prev) => !prev)}
          className="min-h-12 px-4 rounded-xl text-xs font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-200/70 transition cursor-pointer"
        >
          {showLogs ? 'Hide' : 'View'} Offline Queue &amp; Data Source (
          {localQueue.length})
        </button>

        {showLogs && (
          <div className="mt-3 w-full max-w-3xl bg-white border-2 border-slate-200 rounded-2xl p-4 text-left shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <p className="text-xs font-bold text-slate-600">
                Activities Source:{' '}
                <span className="text-slate-900">
                  {activitySource === 'module'
                    ? '@/lib/data'
                    : activitySource === 'localStorage'
                      ? `localStorage (${STORAGE_KEYS.activities})`
                      : 'None (Empty State)'}
                </span>
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={onReloadActivities}
                  className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                >
                  Reload
                </button>
                {activitySource === 'localStorage' && (
                  <button
                    type="button"
                    onClick={onClearLocalActivities}
                    className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-800 text-xs font-bold cursor-pointer"
                  >
                    Clear Sample Data
                  </button>
                )}
              </div>
            </div>

            <div>
              <p className="text-xs font-bold text-slate-500 uppercase tracking-wide mb-2">
                Saved Local Results
              </p>
              <button className="mb-2 rounded-xl bg-indigo-800 px-4 py-3 font-bold text-white"
                type="button" onClick={retryResults} disabled={syncing}>
                {syncing ? 'Checking…' : 'Sync now'}
              </button>
              <p role="status" className="mb-3 text-sm">{syncInfo}</p>
              {cachedLearner() && <LinkGoogleAccount />}
              {localQueue.length === 0 ? (
                <p className="text-sm text-slate-600">
                  Complete an activity to see saved offline records here.
                </p>
              ) : (
                <div className="max-h-56 overflow-y-auto space-y-2">
                  {localQueue.slice(0, 6).map((rec) => (
                    <div
                      key={rec.recordId}
                      className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs font-mono text-slate-800 flex flex-wrap items-center justify-between gap-2"
                    >
                      <div>
                        <span className="font-bold">{rec.activityId}</span> ·{' '}
                        <span>{rec.studentId}</span> ·{' '}
                        <span>{rec.accuracy}%</span> ·{' '}
                        <span>{rec.completionTimeSec}s</span> ·{' '}
                        <span>{rec.attempts} tries</span> ·{' '}
                        <span>{'⭐'.repeat(rec.starsEarned)}</span>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 font-bold">
                        {rec.syncStatus}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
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
  const { result, activity, savedVia, totalRounds } = summary;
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
            💾 {activity.title} saved ({result.syncStatus}) ·{' '}
            {savedVia === 'module' ? 'saveResult()' : 'Offline Queue'}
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
  const [studentProfilesError, setStudentProfilesError] = useState('');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const [pictureLoginAttempt, setPictureLoginAttempt] = useState(0);

  // Template-driven activities loaded from `@/lib/data` or `localStorage`
  const [assignmentView, setAssignmentView] = useState<{
    studentId: string;
    activities: Activity[];
    hasConfiguredAssignments: boolean;
    error: string;
  } | null>(null);
  const [activitySource, setActivitySource] = useState<ActivitySource>('empty');
  const [localQueue, setLocalQueue] = useState<ActivityResult[]>([]);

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

  const refreshActivities = useCallback(() => {
    const learner = cachedLearner();
    if (learner?.activities.length) {
      setActivitySource('module');
      return;
    }
    const loaded = loadTeacherActivities();
    setActivitySource(loaded.source);
  }, []);

  const refreshStudents = useCallback(() => {
    const loadedStudents = loadStudentsFromDataLayer();
    setStudents(loadedStudents);
    setSelectedStudentId((currentId) =>
      currentId && loadedStudents.some((s) => s.id === currentId)
        ? currentId
        : null
    );
  }, []);

  // Hydrate students, activities, offline queue, and star totals on client mount
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    const rafId = window.requestAnimationFrame(async () => {
      try {
        await restoreLearner();
      } catch (error) {
        if (cancelled) return;
        await logout().catch(() => {});
        setStudentProfilesError(signInMessage(error));
        return;
      }
      if (cancelled) return;
      stop = dataModule.watchQueue();
      window.addEventListener('storage', handleStorageChange);
      refreshActivities();
      try { setLocalQueue(readLocalQueue()); }
      catch { setStudentProfilesError('Cannot read saved work. Please ask a teacher.'); return; }

      const savedStars = readStudentStarTotals();
      try {
        const learner = cachedLearner();
        const authorizedStudents = learner ? [learner.student] : readAuthorizedStudents();
        if (learner) setSelectedStudentId(learner.student.id);
        setStudents(
          authorizedStudents.map((student) => ({
            ...student,
            totalStars:
              typeof savedStars[student.id] === 'number'
                ? savedStars[student.id]
                : student.totalStars,
          }))
        );
        const accountLoginStudentId = window.localStorage.getItem(
          'ppdk_student_account_login_id'
        );
        if (
          accountLoginStudentId &&
          authorizedStudents.some(
            (student) => student.id === accountLoginStudentId
          )
        ) {
          setSelectedStudentId(accountLoginStudentId);
        }
        window.localStorage.removeItem('ppdk_student_account_login_id');
        setStudentProfilesError('');
      } catch (error) {
        setStudentProfilesError(
          error instanceof Error
            ? error.message
            : 'Unable to load authorized student profiles.'
        );
      }
    });

    // Sync updates if Admin or Teacher updates records in another tab
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.activities) {
        refreshActivities();
      } else if (event.key === STORAGE_KEYS.resultsQueue) {
        try {
          setLocalQueue(readLocalQueue());
        } catch {
          setStudentProfilesError('Unable to read saved results. Ask a teacher.');
        }
      } else if (event.key === STORAGE_KEYS.studentStars) {
        const savedStars = readStudentStarTotals();
        setStudents((currentStudents) =>
          currentStudents.map((student) => {
            const score = savedStars[student.id];
            return typeof score === 'number' &&
              Number.isSafeInteger(score) &&
              score >= 0
              ? { ...student, totalStars: score }
              : student;
          })
        );
      } else if (
        event.key === AUTHORIZED_STUDENTS_STORAGE_KEY &&
        !cachedLearner()
      ) {
        try {
          const savedStars = readStudentStarTotals();
          setStudents(
            readAuthorizedStudents().map((student) => ({
              ...student,
              totalStars:
                typeof savedStars[student.id] === 'number'
                  ? savedStars[student.id]
                  : student.totalStars,
            }))
          );
          setStudentProfilesError('');
        } catch (error) {
          setStudentProfilesError(
            error instanceof Error
              ? error.message
              : 'Unable to load authorized student profiles.'
          );
        }
      }
    };
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      stop?.();
      window.removeEventListener('storage', handleStorageChange);
      clearPendingTimer();
    };
  }, [clearPendingTimer, refreshActivities, refreshStudents]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  useEffect(() => {
    if (!selectedStudentId) return;
    const refreshAssignments = () => {
      try {
        const learner = cachedLearner();
        const availableActivities =
          learner?.student.id === selectedStudentId
            ? learner.activities
            : undefined;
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
      } catch (error) {
        setAssignmentView({
          studentId: selectedStudentId,
          activities: [],
          hasConfiguredAssignments: true,
          error:
            error instanceof Error
              ? error.message
              : 'Unable to load assigned activities.',
        });
      }
    };

    const frameId = window.requestAnimationFrame(refreshAssignments);
    const unsubscribe = subscribeToTeacherDashboard(refreshAssignments);
    return () => {
      window.cancelAnimationFrame(frameId);
      unsubscribe();
    };
  }, [selectedStudentId]);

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

  const pendingCount = useMemo(
    () => localQueue.filter((item) => item.syncStatus === 'PENDING').length,
    [localQueue]
  );

  const currentRound = rounds[currentRoundIndex] ?? null;

  const handleLoadSampleQuestions = useCallback(() => {
    playFeedbackTone('tap', soundEnabled);
    writeActivitiesToLocalStorage(DEMO_SAMPLE_ACTIVITIES);
    setActivitySource('localStorage');
  }, [soundEnabled]);

  const handleClearLocalActivities = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.activities);
    } catch {
      // Ignore storage errors
    }
    refreshActivities();
  }, [refreshActivities]);

  const handleSelectStudent = useCallback(
    (student: Student) => {
      playFeedbackTone('tap', soundEnabled);
      setSelectedStudentId(student.id);
      try {
        window.localStorage.setItem(STORAGE_KEYS.selectedStudentId, student.id);
      } catch {
        // Ignore storage errors
      }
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
    setPictureLoginAttempt((attempt) => attempt + 1);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.selectedStudentId);
    } catch {
      // Ignore storage errors
    }
  }, [clearPendingTimer]);

  const handleLogout = useCallback(() => {
    clearPendingTimer();
    setActiveActivity(null);
    setRounds([]);
    setCurrentRoundIndex(0);
    setSessionSummary(null);
    setFeedback(INITIAL_FEEDBACK);
    setTriedWrongIds([]);
    setIsRoundLocked(false);
    setSelectedStudentId(null);
    setAttempts(0);
    setCorrectCount(0);
    try {
      window.localStorage.removeItem(STORAGE_KEYS.selectedStudentId);
      window.localStorage.removeItem('ppdk_student_account_login_id');
    } catch {
      // Session state is cleared in memory even if browser storage is unavailable.
    }
    void logout().catch(() => {});
    router.push('/');
  }, [clearPendingTimer, router]);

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

        const savedVia = 'module';
        try {
          if (!dataModule.saveResult(result)) return;
        } catch {
          setCorrectCount(correctCount);
          setAttempts(attempts);
          setFeedback({ status: 'wrong', message: 'Unable to save. Ask a teacher and try again.',
            selectedId: null, feedbackTimeMs: null });
          setIsRoundLocked(false);
          return;
        }

        setLocalQueue((prev) => [
          result,
          ...prev.filter((item) => item.recordId !== result.recordId),
        ]);

        const updatedStars = selectedStudent.totalStars + starsEarned;
        writeStudentStarTotal(selectedStudent.id, updatedStars);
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
          savedVia,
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
        pendingCount={pendingCount}
      />

      <main className="flex-1 flex flex-col">
        {studentProfilesError && !selectedStudent && (
          <p role="alert" className="mx-auto mt-4 w-full max-w-4xl rounded-xl bg-rose-50 p-4 text-rose-800">
            {studentProfilesError}
          </p>
        )}
        {!selectedStudent ? (
          <StudentAvatarPicker
            key={pictureLoginAttempt}
            students={students}
            activeStudentId={selectedStudentId}
            onSelect={handleSelectStudent}
          />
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
                activitySource={activitySource}
                onStartActivity={handleStartActivity}
                onLoadSampleQuestions={handleLoadSampleQuestions}
                onClearLocalActivities={handleClearLocalActivities}
                onReloadActivities={refreshActivities}
                localQueue={localQueue.filter(
                  (row) => row.studentId === selectedStudent.id
                )}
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

      {sessionSummary && (
        <RewardPopupModal
          summary={{ ...sessionSummary, result: localQueue.find(
            row => row.recordId === sessionSummary.result.recordId
          ) ?? sessionSummary.result }}
          onPlayAgain={() => handleStartActivity(sessionSummary.activity)}
          onChooseAnother={handleBackToMenu}
        />
      )}
    </div>
  );
}
