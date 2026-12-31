import { getApps, initializeApp } from 'firebase/app';
import {
  browserPopupRedirectResolver, browserSessionPersistence, connectAuthEmulator,
  getAuth, initializeAuth, GoogleAuthProvider, linkWithPopup, signInWithPopup, type UserCredential,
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
    throw new LoginError('Cloud sign-in is not configured. Please contact the administrator.');
  }
  const name = 'ppdk-' + destination;
  const existing = getApps().find(a => a.name === name);
  const app = existing ?? initializeApp(emulator
    ? { projectId: 'demo-ppdk-usm', apiKey: 'demo-only', appId: 'demo-only' }
    : config, name);
  // Choose persistence at startup so a Google popup opens directly from the click.
  const auth = typeof document === 'undefined' ? getAuth(app) : initializeAuth(app, {
    persistence: browserSessionPersistence,
    popupRedirectResolver: browserPopupRedirectResolver,
  });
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

export class LoginError extends Error {}

export async function identity() {
  const { auth, db } = firebaseClient();
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) throw new Error('Sign in with a linked Firebase account to sync.');
  const row = (await getDoc(doc(db, 'users', uid))).data();
  if (!row) throw new LoginError('Your account is not registered with the PPDK USM Digital Learning Platform. Please contact the administrator.');
  if (!['admin', 'teacher', 'student'].includes(row.role) || auth.currentUser?.uid !== uid) {
    throw new LoginError('Your account has no valid role. Please contact the administrator.');
  }
  if (row.role === 'student' && (typeof row.studentId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(row.studentId))) {
    throw new LoginError('Your student profile is not linked. Please contact the administrator.');
  }
  return { uid, role: row.role as Role, studentId: row.studentId as string | undefined };
}

function clearSelection() {
  linkableUid = undefined;
  sessionStorage.removeItem('ppdk_cloud_learner');
  localStorage.removeItem('ppdk_student_account_login_id');
  localStorage.removeItem('ppdk_selected_student_id');
}

export async function logout() {
  try {
    clearSelection();
  } finally {
    if (cloudEnabled) await signOut(firebaseClient().auth);
  }
}

function googleProvider() {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  return provider;
}

let authenticating = false;

async function signIn(role: Role, authenticate: () => Promise<UserCredential>) {
  if (authenticating) throw new LoginError('Sign-in is already in progress.');
  if (!navigator.onLine) throw new LoginError('Connect to the internet to sign in. Your saved work stays on this device.');
  const { auth } = firebaseClient();
  authenticating = true;
  try {
    clearSelection();
    const { user } = await authenticate();
    const account = await identity();
    if (account.uid !== user.uid || account.role !== role) {
      throw new LoginError('This account cannot use the selected role. Choose the correct role and try again.');
    }
    if (account.role === 'student') {
      const { loadLearner } = await import('./firestore');
      await loadLearner(account.studentId!);
    }
    if (auth.currentUser?.uid !== user.uid) throw new LoginError('Your session changed. Please sign in again.');
    if (user.providerData.some(p => p.providerId === 'password') &&
        !user.providerData.some(p => p.providerId === 'google.com')) {
      linkableUid = user.uid;
      linkUntil = Date.now() + 120_000;
    }
    return account;
  } catch (error) {
    await logout();
    throw error;
  } finally {
    authenticating = false;
  }
}

export function login(email: string, password: string, role: Role) {
  return signIn(role, () => signInWithEmailAndPassword(firebaseClient().auth, email, password));
}

export function loginWithGoogle(role: Role) {
  return signIn(role, () => signInWithPopup(firebaseClient().auth, googleProvider()));
}

// Only offer linking immediately after an authorised password login, in the same page session.
let linkableUid: string | undefined;
let linkUntil = 0;
export function canLinkGoogle() {
  return !!linkableUid && Date.now() < linkUntil && firebaseClient().auth.currentUser?.uid === linkableUid;
}

export async function linkGoogle() {
  const user = firebaseClient().auth.currentUser;
  if (!navigator.onLine || !user || !canLinkGoogle() || authenticating) {
    throw new LoginError('Sign in online with your password again before linking.');
  }
  authenticating = true;
  try {
    const linked = await linkWithPopup(user, googleProvider());
    if (linked.user.uid !== user.uid) throw new LoginError('Your session changed. Please sign in again.');
    linkableUid = undefined;
  } finally {
    authenticating = false;
  }
}

const authMessages: Record<string, string> = {
  'auth/popup-closed-by-user': 'Google sign-in was cancelled. You can try again.',
  'auth/cancelled-popup-request': 'The sign-in window was closed. Please try again.',
  'auth/popup-blocked': 'Allow pop-ups for this site, then try Google again.',
  'auth/network-request-failed': 'Check your internet connection and try again.',
  'auth/operation-not-allowed': 'This sign-in method is disabled. Please contact the administrator.',
  'auth/unauthorized-domain': 'This website is not approved for sign-in. Please contact the administrator.',
  'auth/account-exists-with-different-credential': 'Sign in with your existing password first, then choose Link Google account.',
  'auth/credential-already-in-use': 'This Google account already belongs to another user. Contact the administrator.',
  'auth/email-already-in-use': 'That email belongs to another account. Sign in using its original method.',
  'auth/provider-already-linked': 'A Google account is already linked.',
  'auth/requires-recent-login': 'Sign in with your password again before linking.',
};

export function signInMessage(error: unknown) {
  if (error instanceof LoginError) return error.message;
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  return authMessages[code] ?? (code.startsWith('auth/')
    ? 'Unable to sign in. Check your account details and try again.'
    : 'Unable to verify your account. Check your connection or contact the administrator.');
}

export function cloudError(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
  if (code.startsWith('auth/')) return 'Firebase sign-in failed. Check the account, password and connection.';
  if (code === 'permission-denied') return 'Access denied. Check your role, profile, activity and Firestore rules.';
  if (code) return 'Firebase is unavailable (' + code + '). Try again later.';
  return error instanceof Error ? error.message : 'Cannot contact Firebase. Try again.';
}
