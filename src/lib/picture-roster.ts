import { getStudentStarTotal, validActivity, validStudent, type Student, type Activity } from './data';
import { cloudEnabled, destination, firebaseClient } from './firebase';
import { pictureClassroom } from './firestore';
import { readAuthorizedStudents } from './student-profiles';

export const rosterKey = 'ppdk_picture_roster:' + destination;
export const rosterChanged = 'ppdk:picture-roster';
type Roster = { students: Student[]; activities: Activity[] };

function picture(student: Student): Student {
  return {
    id: student.id,
    name: student.name.trim(),
    avatarUrl: student.avatarUrl.trim(),
    totalStars: student.totalStars,
  };
}

// Legacy local profiles are for the local prototype only. A cloud device requires
// an explicit staff selection, either a specific list or the whole class.
export function readDeviceRoster(strict = false): (Roster & { wholeClass?: boolean }) | null {
  if (!cloudEnabled) return null;
  const raw = window.localStorage.getItem(rosterKey);
  if (!raw) return null;
  let saved;
  try { saved = JSON.parse(raw); } catch { saved = null; }
  if (!Array.isArray(saved?.students) || !saved.students.every(validStudent) ||
      !Array.isArray(saved.activities) || !saved.activities.every(validActivity)) {
    if (strict) throw new Error('Invalid picture cache.');
    return null;
  }
  return saved;
}

export function pictureStudents(): Student[] {
  const students = cloudEnabled ? readDeviceRoster(true)?.students ?? [] : readAuthorizedStudents();
  return students.map(student => ({
    ...picture(student),
    totalStars: getStudentStarTotal(student.id, student.totalStars),
  }));
}

function normalizedName(value: string) {
  return value.normalize('NFC').trim().replace(/\s+/g, ' ').toLowerCase();
}

// Re-read the authorised list at tap time so revoked or ambiguous pairs fail closed.
export function verifyPicture(name: string, avatarUrl: string): Student | null {
  const entered = normalizedName(name);
  if (!entered || !avatarUrl) return null;
  const matches = pictureStudents().filter(student =>
    normalizedName(student.name) === entered && student.avatarUrl === avatarUrl
  );
  return matches.length === 1 ? matches[0] : null;
}

export function saveDeviceRoster(available: Roster, ids: string[] | 'all') {
  const selected = ids === 'all' ? null : new Set(ids);
  const students = available.students.filter(s => !selected || selected.has(s.id)).map(picture);
  const value = JSON.stringify({ wholeClass: selected === null, students, activities: students.length ? available.activities : [] });
  if (window.localStorage.getItem(rosterKey) === value) return;
  window.localStorage.setItem(rosterKey, value);
  window.dispatchEvent(new Event(rosterChanged));
}

// Only a staff-approved whole-class device can automatically add new learners.
export function refreshDeviceRoster(available: Roster) {
  const saved = readDeviceRoster();
  if (saved) saveDeviceRoster(available, saved.wholeClass === true ? 'all' : saved.students.map(s => s.id));
}

export async function refreshBeforeSignOut() {
  if (!cloudEnabled || !navigator.onLine || !readDeviceRoster()) return;
  const { auth } = firebaseClient();
  await auth.authStateReady();
  if (!auth.currentUser) return;
  const current = await pictureClassroom();
  if (current) refreshDeviceRoster(current);
}
