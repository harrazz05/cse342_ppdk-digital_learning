'use client';

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import Link from 'next/link';
import * as dataModule from '@/lib/data';
import type { ActivityResult, Domain, Student } from '@/lib/data';

/* ============================================================================
 * 1. TYPES & INTERFACES
 *    Template-driven `Activity` schema so teacher-created questions from
 *    `@/lib/data` (or `localStorage` fallback) render cleanly without
 *    hardcoded quiz content inside the game UI.
 *
 *    TODO(integration): Export `ActivityFormat` and `Activity` (plus
 *    `getActivities()` / `activities` and `saveResult()`) from `@/lib/data.ts`.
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
  // Matching template (2–4 options)
  options?: ActivityOption[];
  correctAnswer?: string;
  // Counting template
  targetCount?: number;
  itemEmoji?: string;
  itemLabel?: string;
  numberOptions?: number[];
  // Sorting template (2 category buckets, sorted one item at a time)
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
  evalTimeMs: number | null;
}

interface SessionSummary {
  result: ActivityResult;
  activity: Activity;
  correctCount: number;
  totalRounds: number;
  savedVia: 'module' | 'localStorage';
  studentName: string;
  previousStars: number;
  newTotalStars: number;
  sessionStarsEarned: number;
}

type ActivitySource = 'module' | 'localStorage' | 'empty';

type StudentSource = 'module' | 'localStorage' | 'mock';

/* ============================================================================
 * 2. CONSTANTS, THEME MAP, MOCK STUDENTS & OPTIONAL DEMO SAMPLES
 * ============================================================================ */

const STORAGE_KEYS = {
  activities: 'ppdk_activities',
  resultsQueue: 'ppdk_activity_results_queue',
  students: 'ppdk_students',
  studentStars: 'ppdk_student_stars',
  selectedStudentId: 'ppdk_selected_student_id',
} as const;

const AVATAR_CARD_THEMES = [
  'bg-sky-50 border-sky-300 hover:bg-sky-100 hover:border-sky-500 shadow-[0_8px_0_0_#7dd3fc]',
  'bg-amber-50 border-amber-300 hover:bg-amber-100 hover:border-amber-500 shadow-[0_8px_0_0_#fcd34d]',
  'bg-rose-50 border-rose-300 hover:bg-rose-100 hover:border-rose-500 shadow-[0_8px_0_0_#fda4af]',
  'bg-emerald-50 border-emerald-300 hover:bg-emerald-100 hover:border-emerald-500 shadow-[0_8px_0_0_#6ee7b7]',
  'bg-violet-50 border-violet-300 hover:bg-violet-100 hover:border-violet-500 shadow-[0_8px_0_0_#c4b5fd]',
  'bg-orange-50 border-orange-300 hover:bg-orange-100 hover:border-orange-500 shadow-[0_8px_0_0_#fdba74]',
] as const;

const REWARD_CONFETTI_PIECES = [
  { emoji: '🎉', left: '6%', top: '8%', delay: '0ms', duration: '2.4s' },
  { emoji: '✨', left: '20%', top: '4%', delay: '120ms', duration: '2.1s' },
  { emoji: '🌟', left: '80%', top: '5%', delay: '180ms', duration: '2.5s' },
  { emoji: '🎊', left: '92%', top: '12%', delay: '60ms', duration: '2.2s' },
  { emoji: '💛', left: '10%', top: '84%', delay: '220ms', duration: '2.6s' },
  { emoji: '✨', left: '88%', top: '82%', delay: '150ms', duration: '2.3s' },
] as const;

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
 * TODO(integration): Replace MOCK_STUDENTS with active student profiles
 * from the Picture-Based Login module (or exported from `@/lib/data.ts`).
 */
const MOCK_STUDENTS: Student[] = [
  { id: 'stu-01', name: 'Aina', avatarUrl: '🦋', totalStars: 6 },
  { id: 'stu-02', name: 'Adam', avatarUrl: '🦁', totalStars: 9 },
  { id: 'stu-03', name: 'Mei', avatarUrl: '🐼', totalStars: 4 },
  { id: 'stu-04', name: 'Raju', avatarUrl: '🐬', totalStars: 12 },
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
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.resultsQueue);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ActivityResult[]) : [];
  } catch {
    return [];
  }
}

/**
 * Clean adapter for `@/lib/data`'s `saveResult()`.
 * Uses `saveResult()` once teammates implement it; otherwise queues the
 * `PENDING` result safely in `localStorage`.
 */
function persistActivityResult(
  result: ActivityResult
): 'module' | 'localStorage' {
  const maybeSave = (
    dataModule as { saveResult?: (record: ActivityResult) => void }
  ).saveResult;

  if (typeof maybeSave === 'function') {
    maybeSave(result);
    return 'module';
  }

  if (typeof window !== 'undefined') {
    try {
      const existing = readLocalQueue();
      const deduped = existing.filter((r) => r.recordId !== result.recordId);
      window.localStorage.setItem(
        STORAGE_KEYS.resultsQueue,
        JSON.stringify([result, ...deduped])
      );
    } catch {
      // Safe no-op on storage errors
    }
  }
  return 'localStorage';
}

/* ============================================================================
 * 4B. STUDENT LOGIN & SESSION ADAPTERS (Aisar Usm)
 *     Reads student profiles from `@/lib/data` first (`getStudents()` or
 *     `students`), falls back to `localStorage` (`ppdk_students`), then to
 *     `MOCK_STUDENTS` so login works both standalone and integrated.
 * ============================================================================ */

function isValidStudent(raw: unknown): raw is Student {
  if (!raw || typeof raw !== 'object') return false;
  const item = raw as Partial<Student>;
  return (
    typeof item.id === 'string' &&
    item.id.trim().length > 0 &&
    typeof item.name === 'string' &&
    item.name.trim().length > 0 &&
    typeof item.avatarUrl === 'string' &&
    item.avatarUrl.trim().length > 0 &&
    typeof item.totalStars === 'number' &&
    Number.isFinite(item.totalStars) &&
    item.totalStars >= 0
  );
}

function readStudentsFromLocalStorage(): Student[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.students);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidStudent);
  } catch {
    return [];
  }
}

function loadStudents(): { students: Student[]; source: StudentSource } {
  const mod = dataModule as {
    getStudents?: () => unknown;
    students?: unknown;
  };

  if (typeof mod.getStudents === 'function') {
    try {
      const fromFn = mod.getStudents();
      if (Array.isArray(fromFn)) {
        const valid = fromFn.filter(isValidStudent);
        if (valid.length > 0) {
          return { students: valid, source: 'module' };
        }
      }
    } catch {
      // Fall through to localStorage fallback
    }
  } else if (Array.isArray(mod.students)) {
    const valid = mod.students.filter(isValidStudent);
    if (valid.length > 0) {
      return { students: valid, source: 'module' };
    }
  }

  const fromLocal = readStudentsFromLocalStorage();
  if (fromLocal.length > 0) {
    return { students: fromLocal, source: 'localStorage' };
  }

  return { students: MOCK_STUDENTS, source: 'mock' };
}

function readSavedStudentId(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEYS.selectedStudentId);
    return saved && saved.trim().length > 0 ? saved : null;
  } catch {
    return null;
  }
}

function writeSavedStudentId(studentId: string): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.selectedStudentId, studentId);
  } catch {
    // Ignore storage errors gracefully
  }
}

function clearSavedStudentId(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(STORAGE_KEYS.selectedStudentId);
  } catch {
    // Ignore storage errors gracefully
  }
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
  if (typeof window === 'undefined') return () => {};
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
    void sharedAudioCtx.resume().catch(() => {});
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

/* ============================================================================
 * 6A. STUDENT LOGIN & REWARDS COMPONENTS (Aisar Usm)
 *     - StudentAvatarVisual (emoji or image URL with offline fallback)
 *     - StudentAvatarPicker (picture login grid + "Is this you?" confirm)
 *     - RewardPopupModal (celebratory star reward popup after activities)
 * ============================================================================ */

function StudentAvatarVisual({
  avatarUrl,
  name,
  sizeClass = 'text-5xl',
  imgSizeClass = 'h-14 w-14',
}: {
  avatarUrl: string;
  name: string;
  sizeClass?: string;
  imgSizeClass?: string;
}) {
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  const isImageUrl =
    avatarUrl.startsWith('/') ||
    avatarUrl.startsWith('http://') ||
    avatarUrl.startsWith('https://') ||
    avatarUrl.startsWith('data:image/');

  if (isImageUrl && failedUrl !== avatarUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={avatarUrl}
        alt={name}
        onError={() => setFailedUrl(avatarUrl)}
        className={`${imgSizeClass} rounded-2xl object-cover border-2 border-white shadow-sm`}
      />
    );
  }

  const displayEmoji = isImageUrl ? '😊' : avatarUrl;

  return (
    <span aria-hidden="true" className={`leading-none select-none ${sizeClass}`}>
      {displayEmoji}
    </span>
  );
}

function StatusHeader({
  student,
  sessionStarsEarned,
  onSwitchStudent,
  onBackToMenu,
  showBackButton,
  soundEnabled,
  onToggleSound,
  isOnline,
  pendingCount,
}: {
  student: Student | null;
  sessionStarsEarned: number;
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
          ) : !student ? (
            <Link
              href="/"
              className="min-h-14 px-4 rounded-2xl bg-slate-100 border-2 border-slate-300 text-slate-900 font-bold text-base shadow-[0_4px_0_0_#cbd5e1] active:translate-y-1 active:shadow-none hover:bg-slate-200 transition flex items-center gap-2"
              aria-label="Back to home role picker"
            >
              <span aria-hidden="true" className="text-xl">
                🏠
              </span>
              <span className="hidden sm:inline">Home</span>
            </Link>
          ) : (
            <div className="flex items-center gap-2.5">
              <span
                aria-hidden="true"
                className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-100 border-2 border-indigo-300 text-2xl"
              >
                🎓
              </span>
              <div className="leading-tight hidden sm:block">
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
                imgSizeClass="h-11 w-11"
              />
              <div className="text-left leading-tight">
                <p className="font-extrabold text-base text-slate-900 flex items-center gap-1.5">
                  <span>{student.name}</span>
                  <span className="text-[11px] font-bold text-indigo-700 bg-indigo-100 px-2 py-0.5 rounded-full">
                    Switch
                  </span>
                </p>
                <p className="text-sm font-bold text-amber-700">
                  ⭐ {student.totalStars}
                  {sessionStarsEarned > 0 && (
                    <span className="ml-1.5 text-xs font-extrabold text-emerald-700">
                      (+{sessionStarsEarned})
                    </span>
                  )}
                </p>
              </div>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <div className="hidden sm:flex flex-col items-end gap-1">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                isOnline
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                  : 'bg-amber-50 border-amber-400 text-amber-900'
              }`}
              role="status"
            >
              <span
                aria-hidden="true"
                className={`h-2.5 w-2.5 rounded-full ${
                  isOnline ? 'bg-emerald-500' : 'bg-amber-500'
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
            className={`min-h-16 min-w-16 px-4 rounded-2xl border-2 font-bold text-base flex items-center gap-2 transition cursor-pointer ${
              soundEnabled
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
        </div>
      </div>

      <div className="flex sm:hidden items-center justify-center gap-2 mt-2">
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
            isOnline
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-amber-50 border-amber-400 text-amber-900'
          }`}
        >
          <span
            aria-hidden="true"
            className={`h-2 w-2 rounded-full ${
              isOnline ? 'bg-emerald-500' : 'bg-amber-500'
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
  studentSource,
  activeStudentId,
  soundEnabled,
  onSelect,
  onRefreshStudents,
}: {
  students: Student[];
  studentSource: StudentSource;
  activeStudentId: string | null;
  soundEnabled: boolean;
  onSelect: (student: Student) => void;
  onRefreshStudents: () => void;
}) {
  const [candidate, setCandidate] = useState<Student | null>(null);
  const confirmButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!candidate) return;
    confirmButtonRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setCandidate(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [candidate]);

  const handlePickCandidate = (student: Student) => {
    playFeedbackTone('tap', soundEnabled);
    setCandidate(student);
    speakPrompt(`Hi ${student.name}! Is this you?`, soundEnabled);
  };

  const handleCancelCandidate = () => {
    playFeedbackTone('tap', soundEnabled);
    setCandidate(null);
  };

  const handleConfirmCandidate = () => {
    if (!candidate) return;
    const confirmed = candidate;
    setCandidate(null);
    onSelect(confirmed);
  };

  if (candidate) {
    return (
      <section
        aria-labelledby="avatar-confirm-title"
        className="w-full max-w-2xl mx-auto px-4 py-8 flex-1 flex flex-col justify-center"
      >
        <div className="bg-white border-4 border-indigo-300 rounded-[2rem] p-7 sm:p-10 shadow-md text-center ppdk-pop">
          <p className="inline-block px-4 py-1.5 rounded-full bg-indigo-100 text-indigo-900 font-bold text-sm mb-5">
            Ready to Play?
          </p>

          <div className="mx-auto mb-5 h-36 w-36 rounded-[2rem] bg-indigo-50 border-4 border-indigo-200 flex items-center justify-center shadow-inner">
            <StudentAvatarVisual
              avatarUrl={candidate.avatarUrl}
              name={candidate.name}
              sizeClass="text-8xl"
              imgSizeClass="h-28 w-28"
            />
          </div>

          <h1
            id="avatar-confirm-title"
            className="text-3xl sm:text-5xl font-black text-slate-900 mb-3"
          >
            Hi, {candidate.name}!
          </h1>

          <div className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-amber-100 border-2 border-amber-300 text-amber-900 font-extrabold text-xl mb-8">
            <span aria-hidden="true">⭐</span>
            <span>
              {candidate.totalStars}{' '}
              {candidate.totalStars === 1 ? 'Star' : 'Stars'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row gap-4 justify-center">
            <button
              ref={confirmButtonRef}
              type="button"
              onClick={handleConfirmCandidate}
              className="flex-1 min-h-20 px-6 rounded-2xl bg-emerald-600 hover:bg-emerald-700 border-2 border-emerald-700 text-white font-extrabold text-2xl shadow-[0_6px_0_0_#047857] active:translate-y-1 active:shadow-none transition cursor-pointer"
            >
              ✅ Yes, Let&apos;s Play!
            </button>
            <button
              type="button"
              onClick={handleCancelCandidate}
              className="sm:w-44 min-h-20 px-5 rounded-2xl bg-slate-100 hover:bg-slate-200 border-2 border-slate-300 text-slate-800 font-extrabold text-xl shadow-[0_6px_0_0_#cbd5e1] active:translate-y-1 active:shadow-none transition cursor-pointer"
            >
              ↩️ Not Me
            </button>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="avatar-picker-title"
      className="w-full max-w-4xl mx-auto px-4 py-8 flex-1 flex flex-col justify-center"
    >
      <div className="bg-white border-4 border-indigo-200 rounded-[2rem] p-6 sm:p-10 shadow-sm text-center">
        <p className="inline-block px-4 py-1.5 rounded-full bg-indigo-100 text-indigo-900 font-bold text-sm mb-4">
          🎓 PPDK USM · Student Login
        </p>
        <h1
          id="avatar-picker-title"
          className="text-3xl sm:text-5xl font-black text-slate-900 mb-2"
        >
          Tap Your Picture!
        </h1>
        <p className="text-lg font-medium text-slate-600 mb-8">
          No password needed. Pick your picture to start learning.
        </p>

        {students.length === 0 ? (
          <div className="py-10 flex flex-col items-center gap-4">
            <span aria-hidden="true" className="text-6xl">
              🧑‍🎓
            </span>
            <p className="text-xl font-extrabold text-slate-800">
              No student pictures yet
            </p>
            <p className="text-base text-slate-600 max-w-sm">
              Ask your teacher or admin to add student profiles, then tap
              Refresh.
            </p>
            <button
              type="button"
              onClick={onRefreshStudents}
              className="min-h-14 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-lg shadow-[0_5px_0_0_#4338ca] active:translate-y-1 active:shadow-none transition cursor-pointer"
            >
              🔄 Refresh
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 sm:gap-5">
            {students.map((student, idx) => {
              const isSelected = student.id === activeStudentId;
              const colorTheme =
                AVATAR_CARD_THEMES[idx % AVATAR_CARD_THEMES.length];
              return (
                <button
                  key={student.id}
                  type="button"
                  onClick={() => handlePickCandidate(student)}
                  className={`min-h-44 rounded-3xl border-4 p-5 flex flex-col items-center justify-center gap-3 transition cursor-pointer active:translate-y-1 active:shadow-none ${
                    isSelected
                      ? 'bg-indigo-100 border-indigo-500 shadow-[0_8px_0_0_#6366f1]'
                      : colorTheme
                  }`}
                  aria-label={`Select student ${student.name}, ${student.totalStars} stars`}
                >
                  <div className="h-20 w-20 rounded-2xl bg-white/80 border-2 border-white flex items-center justify-center shadow-sm">
                    <StudentAvatarVisual
                      avatarUrl={student.avatarUrl}
                      name={student.name}
                      sizeClass="text-6xl"
                      imgSizeClass="h-16 w-16"
                    />
                  </div>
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
        )}

        <div className="mt-8 flex flex-wrap items-center justify-center gap-3 text-xs font-bold text-slate-500">
          <span className="px-3 py-1 rounded-full bg-slate-100 border border-slate-200">
            Profiles:{' '}
            {studentSource === 'module'
              ? '@/lib/data'
              : studentSource === 'localStorage'
              ? 'Admin Local Profiles'
              : 'Sample Profiles'}
          </span>
        </div>
      </div>
    </section>
  );
}

/* ============================================================================
 * 6B. INTERACTIVE LEARNING ACTIVITIES COMPONENTS
 *     (Template-driven menu, progress bar, matching, counting, sorting)
 * ============================================================================ */

function ActivityMenu({
  student,
  activities,
  activitySource,
  onStartActivity,
  onLoadSampleQuestions,
  onClearLocalActivities,
  onReloadActivities,
  localQueue,
}: {
  student: Student;
  activities: Activity[];
  activitySource: ActivitySource;
  onStartActivity: (activity: Activity) => void;
  onLoadSampleQuestions: () => void;
  onClearLocalActivities: () => void;
  onReloadActivities: () => void;
  localQueue: ActivityResult[];
}) {
  const [showLogs, setShowLogs] = useState(false);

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
            No Questions Yet
          </h2>
          <p className="text-base sm:text-lg font-medium text-slate-600 max-w-md">
            Your teacher has not added any activities yet. You can load sample
            questions to test all 3 game templates right now.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 mt-2">
            <button
              type="button"
              onClick={onLoadSampleQuestions}
              className="min-h-16 px-6 rounded-2xl bg-indigo-600 hover:bg-indigo-700 border-2 border-indigo-700 text-white font-extrabold text-lg shadow-[0_6px_0_0_#4338ca] active:translate-y-1 active:shadow-none transition cursor-pointer"
            >
              ✨ Load Sample Questions
            </button>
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
                Saved Local Results (syncStatus: PENDING)
              </p>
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
          {feedback.evalTimeMs !== null && (
            <span
              className="hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold text-xs"
              title="Local answer evaluation latency"
            >
              ⚡ {feedback.evalTimeMs.toFixed(1)} ms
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
              className={`flex-1 h-4 rounded-full border-2 transition-all duration-300 ${
                isDone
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
        className={`mt-4 min-h-16 rounded-2xl border-2 px-5 py-3 flex items-center justify-center gap-3 text-xl sm:text-2xl font-extrabold transition-all ${
          feedback.status === 'correct'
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
                className={`font-extrabold text-center ${
                  opt.emoji ? 'text-xl sm:text-2xl' : 'text-3xl sm:text-4xl'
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
                aria-label={`${round.itemLabel} ${idx + 1}${
                  isCounted ? `, counted ${countOrder + 1}` : ''
                }`}
                className={`relative h-20 w-20 sm:h-24 sm:w-24 rounded-2xl border-2 flex items-center justify-center transition cursor-pointer ${
                  isCounted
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
        className={`grid gap-4 ${
          round.options.length === 3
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

/* ============================================================================
 * 6C. CELEBRATORY STAR REWARD POPUP (Aisar Usm)
 * ============================================================================ */

function RewardPopupModal({
  summary,
  onPlayAgain,
  onChooseAnother,
  onSwitchStudent,
}: {
  summary: SessionSummary;
  onPlayAgain: () => void;
  onChooseAnother: () => void;
  onSwitchStudent: () => void;
}) {
  const {
    result,
    activity,
    savedVia,
    totalRounds,
    studentName,
    previousStars,
    newTotalStars,
    sessionStarsEarned,
  } = summary;

  const primaryActionRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    primaryActionRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onChooseAnother();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onChooseAnother]);

  const heading =
    result.starsEarned === 3
      ? `Superstar, ${studentName}!`
      : result.starsEarned === 2
      ? `Great Job, ${studentName}!`
      : `Good Try, ${studentName}!`;

  const subMessage =
    result.starsEarned === 3
      ? 'You got every answer right!'
      : result.starsEarned === 2
      ? totalRounds === 1
        ? 'Awesome work finishing this activity!'
        : `Awesome work finishing all ${totalRounds} rounds!`
      : 'You finished the game. Keep going!';

  const milestoneBadge =
    result.accuracy === 100
      ? '🏆 Perfect Score!'
      : Math.floor(newTotalStars / 10) > Math.floor(previousStars / 10)
      ? `🎊 ${Math.floor(newTotalStars / 10) * 10} Stars Milestone!`
      : sessionStarsEarned === result.starsEarned
      ? '✨ First Stars Today!'
      : null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="reward-modal-title"
    >
      <div className="relative overflow-hidden w-full max-w-xl bg-white border-4 border-amber-400 rounded-[2rem] p-6 sm:p-8 text-center shadow-2xl ppdk-pop">
        {/* Decorative floating confetti sparkles (disabled in reduced-motion) */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden"
        >
          {REWARD_CONFETTI_PIECES.map((piece, idx) => (
            <span
              key={idx}
              className="absolute text-2xl sm:text-3xl select-none ppdk-confetti-float"
              style={{
                left: piece.left,
                top: piece.top,
                animationDelay: piece.delay,
                animationDuration: piece.duration,
              }}
            >
              {piece.emoji}
            </span>
          ))}
        </div>

        <div className="relative z-10">
          <div
            className="flex items-center justify-center gap-3 mb-3"
            aria-label={`You earned ${result.starsEarned} out of 3 stars`}
          >
            {[1, 2, 3].map((starNumber) => {
              const earned = starNumber <= result.starsEarned;
              return (
                <span
                  key={starNumber}
                  aria-hidden="true"
                  className={`text-6xl sm:text-7xl select-none transition-transform ${
                    earned
                      ? 'ppdk-star-bounce drop-shadow-md'
                      : 'opacity-25 grayscale'
                  }`}
                  style={{
                    animationDelay: earned
                      ? `${(starNumber - 1) * 160}ms`
                      : '0ms',
                  }}
                >
                  ⭐
                </span>
              );
            })}
          </div>

          {milestoneBadge && (
            <div className="mb-3 flex justify-center">
              <span className="inline-flex items-center gap-1.5 px-4 py-1 rounded-full bg-amber-100 border-2 border-amber-300 text-amber-950 font-extrabold text-sm">
                {milestoneBadge}
              </span>
            </div>
          )}

          <h2
            id="reward-modal-title"
            className="text-3xl sm:text-4xl font-black text-slate-900 mb-1"
          >
            {heading}
          </h2>
          <p className="text-lg font-semibold text-slate-600 mb-5">
            {subMessage}
          </p>

          {/* Total star counter growth pill */}
          <div className="mb-5 inline-flex flex-wrap items-center justify-center gap-2 px-5 py-2.5 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 font-extrabold text-base sm:text-lg">
            <span>⭐ {previousStars}</span>
            <span className="px-2.5 py-0.5 rounded-full bg-emerald-500 text-white text-sm font-black">
              +{result.starsEarned}
            </span>
            <span aria-hidden="true">=</span>
            <span className="text-xl font-black text-amber-900">
              {newTotalStars} Total {newTotalStars === 1 ? 'Star' : 'Stars'}!
            </span>
          </div>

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
              <p className="text-xs font-bold text-violet-800 uppercase">
                Tries
              </p>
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
              ref={primaryActionRef}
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

          <button
            type="button"
            onClick={onSwitchStudent}
            className="mt-4 min-h-12 px-4 rounded-xl text-sm font-bold text-slate-600 hover:text-slate-900 hover:bg-slate-100 transition cursor-pointer"
          >
            👋 Done? Switch Student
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
  evalTimeMs: null,
};

export default function StudentPage() {
  const isOnline = useOnlineStatus();

  // Student Login & Session state (Aisar Usm)
  const [students, setStudents] = useState<Student[]>(MOCK_STUDENTS);
  const [studentSource, setStudentSource] = useState<StudentSource>('mock');
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(
    null
  );
  const [sessionStarsEarned, setSessionStarsEarned] = useState(0);

  // Template-driven activities loaded from `@/lib/data` or `localStorage`
  const [activities, setActivities] = useState<Activity[]>([]);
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

  const refreshStudents = useCallback((): Student[] => {
    const loaded = loadStudents();
    const savedStars = readStudentStarTotals();
    const merged = loaded.students.map((stu) => ({
      ...stu,
      totalStars:
        typeof savedStars[stu.id] === 'number'
          ? savedStars[stu.id]
          : stu.totalStars,
    }));
    setStudents(merged);
    setStudentSource(loaded.source);
    return merged;
  }, []);

  const refreshActivities = useCallback(() => {
    const loaded = loadTeacherActivities();
    setActivities(loaded.activities);
    setActivitySource(loaded.source);
  }, []);

  // Hydrate students, active login session, activities, and offline queue on mount
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      refreshActivities();
      setLocalQueue(readLocalQueue());

      const loadedStudents = refreshStudents();
      const savedStudentId = readSavedStudentId();
      if (savedStudentId) {
        if (loadedStudents.some((stu) => stu.id === savedStudentId)) {
          setSelectedStudentId(savedStudentId);
        } else {
          clearSavedStudentId();
        }
      }
    });

    // Keep in sync if Teacher/Admin updates profiles, stars, or activities in another tab
    const handleStorageChange = (event: StorageEvent) => {
      if (event.key === STORAGE_KEYS.activities) {
        refreshActivities();
      } else if (event.key === STORAGE_KEYS.resultsQueue) {
        setLocalQueue(readLocalQueue());
      } else if (
        event.key === STORAGE_KEYS.students ||
        event.key === STORAGE_KEYS.studentStars
      ) {
        const updatedStudents = refreshStudents();
        const savedId = readSavedStudentId();
        if (savedId && !updatedStudents.some((stu) => stu.id === savedId)) {
          clearSavedStudentId();
          setSelectedStudentId(null);
        }
      } else if (event.key === STORAGE_KEYS.selectedStudentId) {
        setSelectedStudentId(readSavedStudentId());
        setSessionStarsEarned(0);
      }
    };
    window.addEventListener('storage', handleStorageChange);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener('storage', handleStorageChange);
      clearPendingTimer();
    };
  }, [clearPendingTimer, refreshActivities, refreshStudents]);

  const selectedStudent = useMemo(
    () => students.find((s) => s.id === selectedStudentId) ?? null,
    [students, selectedStudentId]
  );

  const pendingCount = useMemo(
    () => localQueue.filter((item) => item.syncStatus === 'PENDING').length,
    [localQueue]
  );

  const currentRound = rounds[currentRoundIndex] ?? null;

  const handleLoadSampleQuestions = useCallback(() => {
    playFeedbackTone('tap', soundEnabled);
    writeActivitiesToLocalStorage(DEMO_SAMPLE_ACTIVITIES);
    setActivities(DEMO_SAMPLE_ACTIVITIES);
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
      setSessionStarsEarned(0);
      writeSavedStudentId(student.id);
      speakPrompt(`Hello ${student.name}! Pick a game to play.`, soundEnabled);
    },
    [soundEnabled]
  );

  const handleSwitchStudent = useCallback(() => {
    clearPendingTimer();
    playFeedbackTone('tap', soundEnabled);
    clearSavedStudentId();
    setActiveActivity(null);
    setRounds([]);
    setCurrentRoundIndex(0);
    setAttempts(0);
    setCorrectCount(0);
    setSessionSummary(null);
    setFeedback(INITIAL_FEEDBACK);
    setTriedWrongIds([]);
    setIsRoundLocked(false);
    setSessionStarsEarned(0);
    setSelectedStudentId(null);
  }, [clearPendingTimer, soundEnabled]);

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

  /**
   * Local answer checking (<100ms target — zero network round-trip).
   */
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

      const evalStart =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const isCorrect = evaluateRoundAnswer(currentRound, answerId);
      const evalEnd =
        typeof performance !== 'undefined' ? performance.now() : Date.now();
      const evalTimeMs = Math.max(0.1, evalEnd - evalStart);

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
          evalTimeMs,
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
        evalTimeMs,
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

        const savedVia = persistActivityResult(result);

        setLocalQueue((prev) => [
          result,
          ...prev.filter((item) => item.recordId !== result.recordId),
        ]);

        const previousStars = selectedStudent.totalStars;
        const updatedStars = previousStars + starsEarned;
        const nextSessionStars = sessionStarsEarned + starsEarned;
        writeStudentStarTotal(selectedStudent.id, updatedStars);
        setSessionStarsEarned(nextSessionStars);
        setStudents((prev) =>
          prev.map((stu) =>
            stu.id === selectedStudent.id
              ? { ...stu, totalStars: updatedStars }
              : stu
          )
        );

        playFeedbackTone('win', soundEnabled);
        speakPrompt(
          `Hooray ${selectedStudent.name}! You earned ${starsEarned} ${
            starsEarned === 1 ? 'star' : 'stars'
          }!`,
          soundEnabled
        );

        setSessionSummary({
          result,
          activity: activeActivity,
          correctCount: nextCorrect,
          totalRounds: rounds.length,
          savedVia,
          studentName: selectedStudent.name,
          previousStars,
          newTotalStars: updatedStars,
          sessionStarsEarned: nextSessionStars,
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
      sessionStarsEarned,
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
        @keyframes ppdkConfettiFloat {
          0%, 100% { transform: translateY(0) rotate(0deg) scale(1); opacity: 0.9; }
          50% { transform: translateY(-10px) rotate(12deg) scale(1.12); opacity: 1; }
        }
        .ppdk-shake { animation: ppdkShake 0.32s ease-in-out; }
        .ppdk-pop { animation: ppdkPop 0.25s ease-out; }
        .ppdk-star-bounce { animation: ppdkStarBounce 0.55s cubic-bezier(0.22, 1, 0.36, 1) both; }
        .ppdk-confetti-float { animation: ppdkConfettiFloat 2.4s ease-in-out infinite; }
        @media (prefers-reduced-motion: reduce) {
          .ppdk-shake, .ppdk-pop, .ppdk-star-bounce, .ppdk-confetti-float {
            animation: none !important;
          }
        }
      `}</style>

      <StatusHeader
        student={selectedStudent}
        sessionStarsEarned={sessionStarsEarned}
        onSwitchStudent={handleSwitchStudent}
        onBackToMenu={handleBackToMenu}
        showBackButton={Boolean(activeActivity)}
        soundEnabled={soundEnabled}
        onToggleSound={handleToggleSound}
        isOnline={isOnline}
        pendingCount={pendingCount}
      />

      <main className="flex-1 flex flex-col">
        {!selectedStudent ? (
          <StudentAvatarPicker
            students={students}
            studentSource={studentSource}
            activeStudentId={selectedStudentId}
            soundEnabled={soundEnabled}
            onSelect={handleSelectStudent}
            onRefreshStudents={refreshStudents}
          />
        ) : !activeActivity || !currentRound ? (
          <ActivityMenu
            student={selectedStudent}
            activities={activities}
            activitySource={activitySource}
            onStartActivity={handleStartActivity}
            onLoadSampleQuestions={handleLoadSampleQuestions}
            onClearLocalActivities={handleClearLocalActivities}
            onReloadActivities={refreshActivities}
            localQueue={localQueue}
          />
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
          summary={sessionSummary}
          onPlayAgain={() => handleStartActivity(sessionSummary.activity)}
          onChooseAnother={handleBackToMenu}
          onSwitchStudent={handleSwitchStudent}
        />
      )}
    </div>
  );
}
