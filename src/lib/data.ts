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
  remote: 'ppdk_mock_remote_results',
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

function validStudent(s: unknown): s is Student {
  return object(s) && text(s.id) && text(s.name) && text(s.avatarUrl) && integer(s.totalStars);
}

function validResult(r: unknown): r is ActivityResult {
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

function validActivity(a: unknown): a is Activity {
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
  retryWhenOnline();
  return readStoredActivities();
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

function resultsAt(key: string) {
  return readList(key, validResult, r => r.recordId);
}

export function getResults() {
  return resultsAt(keys.results);
}

export function getResultsByStudentId(id: string) {
  return getResults().filter(r => r.studentId === id);
}

export function getPendingRecords() {
  return getResults().filter(r => r.syncStatus === 'PENDING');
}

function sameResult(a: ActivityResult, b: ActivityResult) {
  return a.recordId === b.recordId && a.studentId === b.studentId &&
    a.activityId === b.activityId && a.createdAt === b.createdAt &&
    a.attempts === b.attempts && a.accuracy === b.accuracy &&
    a.completionTimeSec === b.completionTimeSec && a.starsEarned === b.starsEarned;
}

// The caller supplies a stable ID for all retries of one completion.
export function saveResult(result: ActivityResult): boolean {
  const pending: ActivityResult = { ...result, syncStatus: 'PENDING' };
  if (!validResult(pending)) throw new Error('Invalid activity result.');
  const rows = getResults();
  const previous = rows.find(r => r.recordId === pending.recordId);
  if (previous && !sameResult(previous, pending)) throw new Error('Conflicting record ID.');
  if (!previous) write(keys.results, [pending, ...rows]);
  retryWhenOnline();
  return !previous;
}

// Simulation only. A real API must acknowledge IDs after committing the batch.
function mockUpload(batch: ActivityResult[]): Set<string> {
  const remote = new Map(resultsAt(keys.remote).map(r => [r.recordId, r]));
  for (const row of batch) {
    const previous = remote.get(row.recordId);
    if (!previous) remote.set(row.recordId, { ...row, syncStatus: 'SYNCED' });
  }
  write(keys.remote, Array.from(remote.values()));
  const stored = new Map(resultsAt(keys.remote).map(r => [r.recordId, r]));
  const acknowledged = new Set<string>();
  for (const row of batch) {
    const copy = stored.get(row.recordId);
    if (copy?.syncStatus === 'SYNCED' && sameResult(copy, row)) acknowledged.add(row.recordId);
  }
  return acknowledged;
}

export function syncPendingRecords(): number {
  if (typeof window === 'undefined' || !window.navigator.onLine) return 0;
  const pending = getPendingRecords();
  if (!pending.length) return 0;
  const ids = mockUpload(pending);
  if (!ids.size || !window.navigator.onLine) return 0;
  const rows = getResults();
  let count = 0;
  for (const row of rows) {
    if (row.syncStatus === 'PENDING' && ids.has(row.recordId)) {
      row.syncStatus = 'SYNCED';
      count++;
    }
  }
  if (count) {
    write(keys.results, rows);
    // Native storage events only reach other tabs. Refresh Student's queue here too.
    window.dispatchEvent(new StorageEvent('storage', { key: keys.results }));
  }
  return count;
}

// Also covers direct visits to /student, where Home is unmounted.
function retryWhenOnline() {
  if (typeof window === 'undefined') return;
  if (window.navigator.onLine) window.setTimeout(attemptSync, 0);
  else window.addEventListener('online', attemptSync, { once: true });
}

function attemptSync() {
  try {
    syncPendingRecords();
    if (getPendingRecords().length) window.addEventListener('online', attemptSync, { once: true });
  } catch {
    // The local write already succeeded. Leave records queued for manual retry.
    window.addEventListener('online', attemptSync, { once: true });
  }
}

// Admin demo reset only. The caller should confirm before discarding local work.
export function resetData() {
  const db = storage();
  for (const key of Object.values(keys)) db.removeItem(key);
  initializeData();
}
