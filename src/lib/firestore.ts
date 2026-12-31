import {
  collection, doc, getDoc, getDocs, query, where, runTransaction, serverTimestamp, Timestamp,
  type DocumentSnapshot,
} from 'firebase/firestore/lite';
import { destination, firebaseClient, identity, LoginError } from './firebase';
import {
  validStudent, validActivity, validResult, sameResult, getActivities, getStudents,
  type Activity, type ActivityResult, type Student,
} from './data';
import { readAuthorizedStudents } from './student-profiles';

type Profile = Student & { revision: number };
export type Classroom = { students: Profile[]; activities: Activity[]; results: ActivityResult[] };

function profile(snapshot: DocumentSnapshot): Profile {
  const s = snapshot.data();
  // Older Console-created profiles predate optimistic revision checks.
  const revision = s?.revision === undefined ? 0 : s.revision;
  if (s?.active !== true || s.id !== snapshot.id || !Number.isInteger(revision) || !validStudent(s)) {
    throw new Error('Invalid or inactive cloud student.');
  }
  return { id: s.id, name: s.name, avatarUrl: s.avatarUrl, totalStars: s.totalStars, revision };
}

function result(snapshot: DocumentSnapshot): ActivityResult {
  const data = snapshot.data();
  if (!data || !(data.createdAt instanceof Timestamp)) throw new Error('Invalid result date.');
  const row = { ...data, createdAt: data.createdAt.toDate().toISOString() };
  if (!validResult(row) || row.recordId !== snapshot.id || row.syncStatus !== 'SYNCED') {
    throw new Error('Invalid cloud result.');
  }
  return row;
}

async function cloudActivities() {
  const docs = await getDocs(collection(firebaseClient().db, 'activities'));
  return docs.docs.map(snapshot => {
    const a = snapshot.data();
    if (!validActivity(a) || a.id !== snapshot.id) throw new Error('Invalid cloud activity.');
    return a;
  });
}

async function activeStudents() {
  const students = collection(firebaseClient().db, 'students');
  const docs = await getDocs(query(students, where('active', '==', true)));
  return docs.docs.map(profile);
}

// Fetch only the classroom data needed for picture login before staff sign-out.
export async function pictureClassroom() {
  const account = await identity();
  if (account.role === 'student') return null;
  const [students, activities] = await Promise.all([activeStudents(), cloudActivities()]);
  return { students, activities };
}

// Staff reads are kept in memory, outside the student's upload queue.
export async function classroom(role: 'admin' | 'teacher'): Promise<Classroom> {
  const account = await identity();
  if (account.role !== role) throw new Error('Sign in with the correct staff role.');
  const { db } = firebaseClient();
  const [people, activities, scores] = await Promise.all([
    activeStudents(), cloudActivities(), getDocs(collection(db, 'activityResults')),
  ]);
  return {
    students: people,
    activities,
    results: scores.docs.map(result).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  };
}

export async function loadLearner(studentId: string) {
  const { auth, db } = firebaseClient();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new LoginError('Please sign in again.');
  let student: Profile;
  try {
    student = profile(await getDoc(doc(db, 'students', studentId)));
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code !== 'permission-denied') throw error;
    throw new LoginError('Your student profile is missing or inactive. Please contact the administrator.');
  }
  const activities = await cloudActivities();
  if (auth.currentUser?.uid !== uid) throw new LoginError('Please sign in again.');
  sessionStorage.setItem('ppdk_cloud_learner', JSON.stringify({ destination, uid, student, activities }));
}

// A session snapshot supports ongoing play, but cannot authorise a new page load.
export async function restoreLearner() {
  if (!sessionStorage.getItem('ppdk_cloud_learner')) return;
  if (!navigator.onLine) throw new LoginError('Reconnect to verify your student account.');
  const account = await identity();
  if (account.role !== 'student' || !account.studentId) {
    throw new LoginError('Please sign in with a student account.');
  }
  await loadLearner(account.studentId);
}

export function cachedLearner(): { student: Student; activities: Activity[] } | null {
  const raw = sessionStorage.getItem('ppdk_cloud_learner');
  if (!raw) return null;
  const cache = JSON.parse(raw);
  return cache?.destination === destination && cache.uid && cache.uid === firebaseClient().auth.currentUser?.uid &&
    validStudent(cache.student) &&
    Array.isArray(cache.activities) && cache.activities.every(validActivity) ? cache : null;
}

// Staff edits require a server transaction. Reject stale forms and keep a tombstone on removal.
export async function changeProfile(student: Student, revision = 0, active = true, importOnly = false) {
  if (!validStudent(student)) throw new Error('Invalid profile.');
  const { db } = firebaseClient();
  const ref = doc(db, 'students', student.id);
  await runTransaction(db, async tx => {
    const current = await tx.get(ref);
    if (current.exists() && importOnly) return;
    if (current.exists() && current.data().revision === undefined) {
      throw new Error('Add numeric revision 1 to this legacy profile in Firestore, then refresh before editing.');
    }
    if ((current.exists() ? current.data().revision : 0) !== revision) {
      throw new Error('Profile changed on another device. Refresh before editing.');
    }
    const { id, name, avatarUrl } = student;
    tx.set(ref, { id, name, avatarUrl, totalStars: current.data()?.totalStars ?? student.totalStars,
      active, revision: revision + 1, updatedAt: serverTimestamp() });
  });
}

// Only an explicit staff action publishes local demo content. Never replace an existing document.
export async function publishMissing() {
  if ((await identity()).role !== 'admin') throw new Error('Administrator required.');
  const { db } = firebaseClient();
  const people = new Map([...readAuthorizedStudents(), ...getStudents()].map(s => [s.id, s]));
  for (const student of people.values()) await changeProfile(student, 0, true, true);
  for (const activity of getActivities()) {
    const ref = doc(db, 'activities', activity.id);
    await runTransaction(db, async tx => {
      if (!(await tx.get(ref)).exists()) tx.set(ref, activity);
    });
  }
}

export async function uploadResult(row: ActivityResult, uid: string) {
  const { db, auth } = firebaseClient();
  const ref = doc(db, 'activityResults', row.recordId);
  await runTransaction(db, async tx => {
    if (auth.currentUser?.uid !== uid) throw new Error('Session changed.');
    const previous = await tx.get(ref);
    if (previous.exists()) {
      if (!sameResult(result(previous), row)) throw new Error('Conflicting result ID. Review local data.');
      return;
    }
    const { recordId, studentId, activityId, attempts, accuracy, completionTimeSec, starsEarned } = row;
    tx.set(ref, { recordId, studentId, activityId, attempts, accuracy, completionTimeSec, starsEarned,
      syncStatus: 'SYNCED', createdAt: Timestamp.fromDate(new Date(row.createdAt)),
      receivedAt: serverTimestamp(), submittedBy: uid });
  }, { maxAttempts: 3 });
}
