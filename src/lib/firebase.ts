import { getApps, initializeApp } from 'firebase/app';
import {
  browserSessionPersistence, connectAuthEmulator, getAuth, setPersistence,
  signInWithEmailAndPassword, signOut,
} from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore } from 'firebase/firestore/lite';

const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};
const emulator = process.env.NEXT_PUBLIC_FIREBASE_EMULATORS === 'true';
export const cloudEnabled = emulator || Object.values(config).some(Boolean);
export const destination = emulator ? 'emulator:demo-ppdk-usm' : config.projectId;
export type Role = 'admin' | 'teacher' | 'student';

function createClient() {
  if (typeof window === 'undefined') throw new Error('Firebase requires a browser.');
  if (!emulator && (!config.apiKey || !config.projectId || !config.appId || !config.authDomain)) {
    throw new Error('Firebase setup incomplete. Check .env.local and restart Next.js.');
  }
  const name = 'ppdk-' + destination;
  const existing = getApps().find(a => a.name === name);
  const app = existing ?? initializeApp(emulator
    ? { projectId: 'demo-ppdk-usm', apiKey: 'demo-only', appId: 'demo-only' }
    : config, name);
  const auth = getAuth(app);
  const db = getFirestore(app);
  if (emulator && !existing) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
  }
  return { auth, db };
}

let client: ReturnType<typeof createClient> | undefined;
export function firebaseClient() {
  return client ??= createClient();
}

export async function identity() {
  const { auth, db } = firebaseClient();
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with a linked Firebase account to sync.');
  const row = (await getDoc(doc(db, 'users', uid))).data();
  if (!row || !['admin', 'teacher', 'student'].includes(row.role) ||
    (row.role === 'student' && typeof row.studentId !== 'string') || auth.currentUser?.uid !== uid) {
    throw new Error('Ask your project administrator to check your Firebase role.');
  }
  return { uid, role: row.role as Role, studentId: row.studentId as string | undefined };
}

export async function logout() {
  if (!cloudEnabled) return;
  sessionStorage.removeItem('ppdk_cloud_learner');
  await signOut(firebaseClient().auth);
}

export async function login(email: string, password: string, role: Role) {
  const { auth } = firebaseClient();
  await logout();
  await setPersistence(auth, browserSessionPersistence);
  try {
    await signInWithEmailAndPassword(auth, email, password);
    const account = await identity();
    if (account.role !== role) throw new Error('Choose the correct role for this account.');
    return account;
  } catch (error) {
    await logout();
    throw error;
  }
}

export function cloudError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code.startsWith('auth/')) return 'Firebase sign-in failed. Check the account, password and connection.';
  if (code === 'permission-denied') return 'Access denied. Check your role, profile, activity and Firestore rules.';
  if (code) return 'Firebase is unavailable (' + code + '). Try again later.';
  return error instanceof Error ? error.message : 'Cannot contact Firebase. Try again.';
}
