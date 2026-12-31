'use client';

import { cloudEnabled, signInMessage, login, logout } from '@/lib/firebase';
import { GoogleSignIn } from '../../google-sign-in';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import {
  createStudentAccount,
  verifyStudentAccount,
} from '@/lib/student-accounts';
import {
  authorizeStudentWithTeacherId,
  isTeacherIdValidForSignup,
  readAuthorizedStudents,
  removeAuthorizedStudentProfile,
} from '@/lib/student-profiles';

const STUDENT_AVATARS = ['🦋', '🦁', '🐼', '🐬', '🐸', '🐰', '🐢', '🦉'];
const ACCOUNT_LOGIN_STUDENT_ID_STORAGE_KEY = 'ppdk_student_account_login_id';

export default function StudentAccountPage() {
  const router = useRouter();
  const [mode, setMode] = useState<'sign-in' | 'create'>('sign-in');
  const [useFirebase, setUseFirebase] = useState(cloudEnabled);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(STUDENT_AVATARS[0]);
  const [teacherId, setTeacherId] = useState('');
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  function changeMode(nextMode: 'sign-in' | 'create') {
    setMode(nextMode);
    setMessage('');
    setIsError(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;
    setIsSubmitting(true);
    setMessage('');

    try {
      if (cloudEnabled && mode === 'sign-in' && useFirebase) {
        try {
          await login(username.trim(), password, 'student');
          router.push('/student');
          return;
        } catch (error) {
          throw new Error(signInMessage(error));
        }
      }
      if (cloudEnabled) await logout().catch(() => {});
      if (mode === 'create') {
        if (!isTeacherIdValidForSignup(teacherId)) {
          throw new Error('That teacher ID is not valid. Please check with your teacher.');
        }

        const student = authorizeStudentWithTeacherId(
          name,
          avatarUrl,
          teacherId
        );
        try {
          await createStudentAccount(student.id, username, password);
        } catch (error) {
          removeAuthorizedStudentProfile(student.id);
          throw error;
        }
        window.localStorage.setItem(ACCOUNT_LOGIN_STUDENT_ID_STORAGE_KEY, student.id);
        router.push('/student');
        return;
      }

      const account = await verifyStudentAccount(username, password);
      if (!account) {
        throw new Error('Username or password is incorrect.');
      }

      const student = readAuthorizedStudents().find(
        (profile) => profile.id === account.studentId
      );
      if (!student) {
        throw new Error(
          'This student profile is not authorized. Please ask a teacher to help.'
        );
      }

      window.localStorage.setItem(ACCOUNT_LOGIN_STUDENT_ID_STORAGE_KEY, student.id);
      router.push('/student');
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to continue. Please try again or ask your teacher for help.'
      );
      setIsError(true);
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f5f3fa] px-4 py-8 text-slate-800">
      <section className="w-full max-w-xl rounded-[2rem] bg-white p-6 shadow-[0_24px_80px_-32px_rgba(54,35,92,0.3)] sm:p-10">
        <Link
          href="/"
          className="text-sm font-bold text-[#7155a3] hover:underline"
        >
          ← All sign-in options
        </Link>
        <p className="mt-8 text-sm font-bold text-[#7155a3]">
          Student · Username &amp; password
        </p>
        <h1 className="mt-1 text-3xl font-extrabold text-slate-900">
          {mode === 'sign-in' ? 'Welcome back' : 'Create your account'}
        </h1>
        <p className="mt-2 text-sm leading-6 text-slate-600">
          {mode === 'sign-in'
            ? 'Sign in with the account details your teacher helped you set up.'
            : 'Ask your teacher for a code before creating your account.'}
        </p>

        <div
          role="tablist"
          aria-label="Student account options"
          className="mt-6 grid grid-cols-2 rounded-xl bg-slate-100 p-1"
        >
          <button
            type="button"
            disabled={isSubmitting}
            role="tab"
            aria-selected={mode === 'sign-in'}
            onClick={() => changeMode('sign-in')}
            className={`min-h-11 rounded-lg text-sm font-bold ${
              mode === 'sign-in'
                ? 'bg-white text-[#392268] shadow-sm'
                : 'text-slate-600'
            }`}
          >
            Sign in
          </button>
          <button
            type="button"
            disabled={isSubmitting}
            role="tab"
            aria-selected={mode === 'create'}
            onClick={() => changeMode('create')}
            className={`min-h-11 rounded-lg text-sm font-bold ${
              mode === 'create'
                ? 'bg-white text-[#392268] shadow-sm'
                : 'text-slate-600'
            }`}
          >
            Create account
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          {mode === 'create' && (
            <>
              <div>
                <label
                  htmlFor="student-full-name"
                  className="mb-2 block text-sm font-bold text-slate-700"
                >
                  Student name
                </label>
                <input
                  id="student-full-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                  maxLength={60}
                  autoComplete="name"
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-4 outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                  placeholder="Enter your name"
                />
              </div>
              <div>
                <label
                  htmlFor="student-avatar"
                  className="mb-2 block text-sm font-bold text-slate-700"
                >
                  Choose your picture
                </label>
                <select
                  id="student-avatar"
                  value={avatarUrl}
                  onChange={(event) => setAvatarUrl(event.target.value)}
                  className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-lg outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                >
                  {STUDENT_AVATARS.map((avatar) => (
                    <option key={avatar} value={avatar}>
                      {avatar}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-slate-500">
                  Your teacher ID also authorizes this picture for picture
                  login.
                </p>
              </div>
              <div>
                <label
                  htmlFor="teacher-id"
                  className="mb-2 block text-sm font-bold text-slate-700"
                >
                  Teacher ID
                </label>
                <input
                  id="teacher-id"
                  value={teacherId}
                  onChange={(event) => setTeacherId(event.target.value)}
                  required
                  autoCapitalize="characters"
                  autoComplete="off"
                  className="min-h-12 w-full rounded-xl border border-slate-300 px-4 font-mono uppercase outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                  placeholder="Enter your teacher's ID (for example TCH-001)"
                />
              </div>
            </>
          )}

          <div>
            {cloudEnabled && mode === 'sign-in' && (
              <label className="mb-4 flex items-center gap-2 font-bold">
                <input type="checkbox" checked={useFirebase} onChange={e => setUseFirebase(e.target.checked)} />
                Use linked Firebase account
              </label>
            )}
            <label
              htmlFor="student-username"
              className="mb-2 block text-sm font-bold text-slate-700"
            >
              {useFirebase && mode === 'sign-in' ? 'Firebase email' : 'Local username'}
            </label>
            <input
              id="student-username"
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              required
              minLength={3}
              maxLength={mode === 'sign-in' ? 254 : 30}
              autoComplete="username"
              className="min-h-12 w-full rounded-xl border border-slate-300 px-4 outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
              placeholder={useFirebase && mode === 'sign-in' ? 'Firebase email' : 'Choose a username'}
            />
          </div>
          <div>
            <label
              htmlFor="student-password"
              className="mb-2 block text-sm font-bold text-slate-700"
            >
              Password
            </label>
            <input
              id="student-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
              minLength={mode === 'create' ? 8 : undefined}
              autoComplete={
                mode === 'create' ? 'new-password' : 'current-password'
              }
              className="min-h-12 w-full rounded-xl border border-slate-300 px-4 outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
              placeholder={
                mode === 'create'
                  ? 'Create a password (at least 8 characters)'
                  : 'Enter your password'
              }
            />
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="min-h-14 w-full rounded-2xl bg-[#5b3b91] px-5 py-3 font-bold text-white hover:bg-[#4d327b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268] disabled:cursor-wait disabled:opacity-60"
          >
            {isSubmitting
              ? 'Please wait...'
              : mode === 'sign-in'
                ? 'Sign in and start learning'
                : 'Create account with teacher ID'}
          </button>
        </form>

        {mode === 'sign-in' && (
          <GoogleSignIn role="student" disabled={isSubmitting} onBusy={setIsSubmitting}
            onError={notice => { setIsError(true); setMessage(notice); }} />
        )}

        {message && (
          <p
            role={isError ? 'alert' : 'status'}
            className={`mt-4 rounded-xl p-3 text-sm ${
              isError
                ? 'bg-rose-50 text-rose-800'
                : 'bg-emerald-50 text-emerald-800'
            }`}
          >
            {message}
          </p>
        )}

        <p className="mt-6 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
          Local usernames and picture login are for demonstrations only.
          Use a registered Firebase or Google account for cloud sync.
        </p>
      </section>
    </main>
  );
}
