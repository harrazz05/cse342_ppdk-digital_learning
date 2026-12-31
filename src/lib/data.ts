import { cloudEnabled, cloudError, destination, identity } from './firebase';

export type Domain = 'literacy' | 'numeracy' | 'cognitive' | 'communication' | 'social';
export type SyncStatus = 'PENDING' | 'SYNCED';

export interface Student {
  id: string;
  name: string;
  avatarUrl: string;
  totalStars: number;
}

export interface ActivityResult {
  recordId: string;
  studentId: string;
  activityId: string;
  attempts: number;
  accuracy: number;
  completionTimeSec: number;
  starsEarned: number;
  syncStatus: SyncStatus;
  createdAt: string;
}

export type ActivityFormat = 'matching' | 'counting' | 'sorting';

export interface ActivityOption {
  id: string;
  label: string;
  emoji?: string;
}

export interface SortingBucket {
  id: string;
  label: string;
  emoji?: string;
}

export interface SortingItem {
  id: string;
  label: string;
  emoji: string;
  categoryId: string;
}

export interface Activity {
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

const students: Student[] = [
  { id: 'stu-01', name: 'Aina', avatarUrl: '🦋', totalStars: 6 },
  { id: 'stu-02', name: 'Adam', avatarUrl: '🦁', totalStars: 9 },
  { id: 'stu-03', name: 'Mei', avatarUrl: '🐼', totalStars: 4 },
  { id: 'stu-04', name: 'Raju', avatarUrl: '🐬', totalStars: 12 },
];

const activities: Activity[] = [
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

  {
    id: 'sample-matching-2',
    title: 'Ask for Water',
    domain: 'communication',
    format: 'matching',
    prompt: 'I am thirsty. What do I need?',
    options: [
      { id: 'water', label: 'Water', emoji: '🥛' },
      { id: 'book', label: 'Book', emoji: '📘' },
    ],
    correctAnswer: 'water',
  },
  {
    id: 'sample-matching-3',
    title: 'Say Hello',
    domain: 'social',
    format: 'matching',
    prompt: 'How can we greet a friend?',
    options: [
      { id: 'sleep', label: 'Sleep', emoji: '😴' },
      { id: 'wave', label: 'Wave', emoji: '👋' },
    ],
    correctAnswer: 'wave',
  },
];

const keys = {
  students: 'ppdk_students',
  activities: 'ppdk_activities',
  results: 'ppdk_activity_results_queue',
  stars: 'ppdk_student_stars',
  selected: 'ppdk_selected_student_id',
};

function storage(): Storage {
  if (typeof window === 'undefined') throw new Error('Browser storage required.');
  return window.localStorage;
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function integer(value: unknown, min = 0): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min;
}

export function validStudent(s: unknown): s is Student {
  return object(s) && text(s.id) && text(s.name) && text(s.avatarUrl) && integer(s.totalStars);
}

export function validResult(r: unknown): r is ActivityResult {
  return object(r) && text(r.recordId) && text(r.studentId) && text(r.activityId) &&
    integer(r.attempts, 1) && typeof r.accuracy === 'number' && r.accuracy >= 0 && r.accuracy <= 100 &&
    integer(r.completionTimeSec) && integer(r.starsEarned) && r.starsEarned <= 3 &&
    (r.syncStatus === 'PENDING' || r.syncStatus === 'SYNCED') &&
    text(r.createdAt) && Number.isFinite(Date.parse(r.createdAt));
}

function validOptions(list: unknown): list is ActivityOption[] {
  return Array.isArray(list) && list.every(o => object(o) && text(o.id) && text(o.label) &&
    (o.emoji === undefined || text(o.emoji))) && new Set(list.map(o => o.id)).size === list.length;
}

export function validActivity(a: unknown): a is Activity {
  if (!object(a) || !text(a.id) || !text(a.title) || !text(a.domain) ||
    !['literacy', 'numeracy', 'cognitive', 'communication', 'social'].includes(a.domain) ||
    ![a.description, a.prompt, a.promptEmoji, a.itemLabel, a.itemEmoji]
      .every(v => v === undefined || typeof v === 'string')) return false;

  if (a.format === 'matching') {
    return validOptions(a.options) && a.options.length >= 2 && a.options.length <= 4 &&
      a.options.some(o => o.id === a.correctAnswer);
  }
  if (a.format === 'counting') {
    const choices = a.numberOptions;
    return integer(a.targetCount, 1) && a.targetCount <= 20 &&
      (choices === undefined || (Array.isArray(choices) && choices.every(n => integer(n)) &&
        (choices.length < 4 || choices.slice(0, 4).includes(a.targetCount))));
  }
  const buckets = a.categories;
  return a.format === 'sorting' && validOptions(buckets) && buckets.length === 2 &&
    validOptions(a.items) && a.items.length > 0 && a.items.every(item =>
      text(item.emoji) && 'categoryId' in item && buckets.some(b => b.id === item.categoryId));
}

// Never replace damaged data with seeds or write a filtered subset over the original.
function readList<T>(key: string, valid: (row: unknown) => row is T, id: (row: T) => string): T[] {
  if (typeof window === 'undefined') return [];
  const raw = storage().getItem(key);
  if (raw === null) return [];
  const rows: unknown = JSON.parse(raw);
  if (!Array.isArray(rows) || !rows.every(valid) || new Set(rows.map(id)).size !== rows.length) {
    throw new Error('Invalid or duplicate records in ' + key);
  }
  return rows;
}

function write(key: string, value: unknown) {
  storage().setItem(key, JSON.stringify(value));
}

export function initializeData() {
  if (typeof window === 'undefined') return;
  const db = storage();
  if (db.getItem(keys.students) === null) write(keys.students, students);
  if (db.getItem(keys.activities) === null) write(keys.activities, activities);
  if (db.getItem(keys.results) === null) write(keys.results, []);
}

function profiles() {
  return readList(keys.students, validStudent, s => s.id);
}

function starTotals() {
  const totals: unknown = JSON.parse(storage().getItem(keys.stars) ?? '{}');
  if (!object(totals)) throw new Error('Invalid star totals.');
  return totals;
}

export function getStudents(): Student[] {
  initializeData();
  return readStoredStudents();
}

// Read-only variants avoid seed writes when the teacher page is opened.
export function readStoredStudents(): Student[] {
  const rows = typeof window === 'undefined' || storage().getItem(keys.students) === null
    ? students
    : profiles();
  if (typeof window === 'undefined') return rows;
  const totals = starTotals();
  return rows.map(s => {
    const score = totals[s.id];
    return integer(score) ? { ...s, totalStars: score } : s;
  });
}

export function getStudentStarTotal(id: string, fallback = 0): number {
  if (typeof window === 'undefined') return fallback;
  const score = starTotals()[id];
  return integer(score) ? score : fallback;
}

export function setStudentStarTotal(id: string, totalStars: number): void {
  if (!text(id) || !integer(totalStars)) throw new Error('Invalid student star total.');
  const totals = starTotals();
  totals[id] = totalStars;
  write(keys.stars, totals);
}

export function readStoredActivities(): Activity[] {
  if (typeof window === 'undefined' || storage().getItem(keys.activities) === null) {
    return activities;
  }
  return readList(keys.activities, validActivity, a => a.id);
}

export function getStudentById(id: string) {
  return getStudents().find(s => s.id === id);
}

export function addStudent(student: Student) {
  initializeData();
  const rows = profiles();
  if (!validStudent(student) || rows.some(s => s.id === student.id) ||
    student.id in starTotals() || getResultsByStudentId(student.id).length > 0) {
    throw new Error('Invalid or duplicate student.');
  }
  write(keys.students, [...rows, student]);
}

export function updateStudent(id: string, changes: Partial<Pick<Student, 'name' | 'avatarUrl'>>) {
  initializeData();
  const rows = profiles();
  const student = rows.find(s => s.id === id);
  if (!student) throw new Error('Unknown student.');
  if (changes.name !== undefined) student.name = changes.name;
  if (changes.avatarUrl !== undefined) student.avatarUrl = changes.avatarUrl;
  if (!validStudent(student)) throw new Error('Invalid student.');
  write(keys.students, rows);
}

// Keep historical results. Use a fresh ID for each new learner.
export function deleteStudent(id: string) {
  initializeData();
  const rows = profiles();
  if (!rows.some(s => s.id === id)) return;
  write(keys.students, rows.filter(s => s.id !== id));
  if (storage().getItem(keys.selected) === id) storage().removeItem(keys.selected);
}

export function getActivities(): Activity[] {
  initializeData();
  return readList(keys.activities, validActivity, a => a.id);
}

export function getActivityById(id: string) {
  return getActivities().find(a => a.id === id);
}

export function saveActivity(activity: Activity) {
  if (!validActivity(activity)) throw new Error('Invalid activity.');
  const rows = getActivities();
  const index = rows.findIndex(a => a.id === activity.id);
  if (index < 0) rows.push(activity);
  else rows[index] = activity;
  write(keys.activities, rows);
}

// Each result has its own durable key so simultaneous tabs cannot replace one another's work.
// Keep the old array as a compatibility view for earlier versions and DevTools.
const prefix = 'ppdk_result:';
type Stored = ActivityResult & { acknowledgedBy?: string };

function journalKeys() {
  return Object.keys(storage()).filter(key => key.startsWith(prefix));
}

export function getResults(): ActivityResult[] {
  if (typeof window === 'undefined') return [];
  const previous = readList(keys.results, validResult, r => r.recordId);
  const rows = new Map<string, Stored>(previous.map(r => [r.recordId, r]));
  for (const key of journalKeys()) {
    const raw = storage().getItem(key);
    if (raw === null) continue;
    const row: unknown = JSON.parse(raw);
    if (!validResult(row) || prefix + row.recordId !== key) throw new Error('Invalid saved result.');
    const existing = rows.get(row.recordId);
    if (existing && !sameResult(existing, row)) throw new Error('Conflicting result ID.');
    rows.set(row.recordId, row);
  }
  return Array.from(rows.values(), (row): ActivityResult => ({
    ...row,
    syncStatus: destination && row.acknowledgedBy === destination ? 'SYNCED' : 'PENDING',
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

function refreshQueue() {
  const rows = getResults();
  const value = JSON.stringify(rows);
  if (storage().getItem(keys.results) !== value) storage().setItem(keys.results, value);
  window.dispatchEvent(new StorageEvent('storage', { key: keys.results }));
}

export function getResultsByStudentId(id: string) {
  return getResults().filter(r => r.studentId === id);
}

export function getPendingRecords() {
  return getResults().filter(r => r.syncStatus === 'PENDING');
}

export function sameResult(a: ActivityResult, b: ActivityResult) {
  return a.recordId === b.recordId && a.studentId === b.studentId &&
    a.activityId === b.activityId && Date.parse(a.createdAt) === Date.parse(b.createdAt) &&
    a.attempts === b.attempts && a.accuracy === b.accuracy &&
    a.completionTimeSec === b.completionTimeSec && a.starsEarned === b.starsEarned;
}

export function saveResult(result: ActivityResult, mode: 'auto' | 'local' = 'auto'): boolean {
  const row: Stored = { ...result, syncStatus: 'PENDING' };
  delete row.acknowledgedBy;
  if (!validResult(row)) throw new Error('Invalid activity result.');
  const previous = getResults().find(r => r.recordId === row.recordId);
  if (previous && !sameResult(previous, row)) throw new Error('Conflicting record ID.');
  if (!previous) write(prefix + row.recordId, row);
  try {
    refreshQueue();
  } catch {
    // The journal is authoritative even if the compatibility array no longer fits.
    notify('Result saved. Free browser storage to update the queue display.');
  }
  // Picture-only sessions leave uploads to a signed-in administrator.
  if (mode === 'auto') {
    retries = 0;
    scheduleSync();
  }
  return !previous;
}

let active: Promise<number> | undefined;
let timer: number | undefined;
let retries = 0;
let generation = 0;

function notify(message: string) {
  window.dispatchEvent(new CustomEvent('ppdk-sync', { detail: message }));
}

async function uploadPending(manual: boolean) {
  const version = generation;
  if (!cloudEnabled) throw new Error('Firebase is not configured. Results stay on this device.');
  if (!navigator.onLine) throw new Error('Offline. Results will retry on reconnection.');
  const pending = getPendingRecords();
  if (!pending.length) return 0;
  const account = await identity();
  // A staff session must not silently import someone else's local history.
  const eligible = pending.filter(row => account.role === 'student'
    ? row.studentId === account.studentId : manual && account.role === 'admin');
  if (!eligible.length) {
    if (!manual) {
      notify('Pending results need their linked student account or administrator sync.');
      return 0;
    }
    throw new Error('Use the linked student account or run an administrator sync.');
  }
  const { uploadResult } = await import('./firestore');
  let count = 0;
  let failure = '';
  for (const row of eligible) {
    if (version !== generation || !navigator.onLine) break;
    try {
      await uploadResult(row, account.uid);
      if (version !== generation) break;
      const latest = getResults().find(r => r.recordId === row.recordId);
      if (latest && sameResult(latest, row)) {
        write(prefix + row.recordId, { ...latest, syncStatus: 'SYNCED', acknowledgedBy: destination });
        count++;
      }
    } catch (error) {
      failure = cloudError(error);
    }
  }
  refreshQueue();
  if (!navigator.onLine) throw new Error('Connection interrupted. Check pending results.');
  if (failure) throw new Error(`${count} confirmed. ${failure} Unconfirmed results remain pending.`);
  return count;
}

export function syncPendingRecords(manual = true): Promise<number> {
  if (active) return manual ? active.catch(() => 0).then(() => syncPendingRecords(true)) : active;
  const run = () => uploadPending(manual);
  const task = async () => navigator.locks ? await navigator.locks.request('ppdk-upload', run) : run();
  active = task().finally(() => { active = undefined; });
  return active;
}

function scheduleSync(delay = 50) {
  if (typeof window === 'undefined') return;
  window.clearTimeout(timer);
  timer = window.setTimeout(async () => {
    if (active) {
      await active.catch(() => 0);
      scheduleSync();
      return;
    }
    try {
      if (!getPendingRecords().length) return;
      refreshQueue();
      const count = await syncPendingRecords(false);
      retries = 0;
      if (count) notify(`${count} confirmed by Firestore.`);
    } catch (error) {
      notify(cloudError(error));
      const permanent = error instanceof Error && /Sign in|denied|role|setup|Conflicting/.test(error.message);
      if (!permanent && cloudEnabled && navigator.onLine && retries < 4) scheduleSync(2000 * 2 ** retries++);
    }
  }, delay);
}

export function watchQueue() {
  const reconnect = () => { retries = 0; scheduleSync(); };
  const changed = (event: StorageEvent) => {
    if (event.key?.startsWith(prefix)) reconnect();
  };
  window.addEventListener('online', reconnect);
  window.addEventListener('storage', changed);
  window.addEventListener('pageshow', reconnect);
  reconnect();
  return () => {
    window.removeEventListener('online', reconnect);
    window.removeEventListener('storage', changed);
    window.removeEventListener('pageshow', reconnect);
  };
}

// Reset only local demo data. Never issue cloud deletes.
export function resetData() {
  generation++;
  window.clearTimeout(timer);
  const db = storage();
  for (const key of [...Object.values(keys), ...journalKeys()]) db.removeItem(key);
  initializeData();
}
