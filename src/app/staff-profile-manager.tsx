'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  getOrCreateTeacherCode,
  authorizeStudentProfile,
  readAuthorizedStudents,
  removeAuthorizedStudentProfile,
  rotateTeacherCode,
  type AuthorizedStudent,
  type StaffRole,
} from '@/lib/student-profiles';
import { removeStudentAccount } from '@/lib/student-accounts';

const STUDENT_AVATARS = ['🦋', '🦁', '🐼', '🐬', '🐸', '🐰', '🐢', '🦉'];

export default function StaffProfileManager({ role }: { role: StaffRole }) {
  const [profiles, setProfiles] = useState<AuthorizedStudent[]>([]);
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(STUDENT_AVATARS[0]);
  const [teacherCode, setTeacherCode] = useState('');
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  const refreshProfiles = useCallback(() => {
    try {
      setProfiles(readAuthorizedStudents());
      setMessage('');
      setIsError(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to load student profiles from this browser.'
      );
      setIsError(true);
    }
  }, []);

  useEffect(() => {
    const frameId = window.requestAnimationFrame(refreshProfiles);
    window.addEventListener('storage', refreshProfiles);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('storage', refreshProfiles);
    };
  }, [refreshProfiles]);

  useEffect(() => {
    if (role !== 'teacher') return;

    const frameId = window.requestAnimationFrame(() => {
      try {
        setTeacherCode(getOrCreateTeacherCode());
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : 'Unable to load the teacher code.'
        );
        setIsError(true);
      }
    });
    const syncTeacherCode = () => {
      try {
        setTeacherCode(getOrCreateTeacherCode());
      } catch (error) {
        setMessage(
          error instanceof Error ? error.message : 'Unable to load the teacher code.'
        );
        setIsError(true);
      }
    };
    window.addEventListener('storage', syncTeacherCode);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('storage', syncTeacherCode);
    };
  }, [role]);

  function handleAuthorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      authorizeStudentProfile(name, avatarUrl, role);
      setName('');
      refreshProfiles();
      setMessage(`${name.trim()} is authorized for picture login.`);
      setIsError(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to authorize this student profile.'
      );
      setIsError(true);
    }
  }

  function handleRevoke(student: AuthorizedStudent) {
    if (!window.confirm(`Remove ${student.name} from picture login?`)) return;
    try {
      removeStudentAccount(student.id);
      removeAuthorizedStudentProfile(student.id);
      refreshProfiles();
      setMessage(`${student.name}'s picture login access was removed.`);
      setIsError(false);
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : 'Unable to remove this student profile.'
      );
      setIsError(true);
    }
  }

  const roleTitle = role === 'teacher' ? 'Teacher' : 'Administrator';

  function handleRotateTeacherCode() {
    try {
      setTeacherCode(rotateTeacherCode());
      setMessage('A new teacher code is ready to share with your students.');
      setIsError(false);
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : 'Unable to rotate the teacher code.'
      );
      setIsError(true);
    }
  }

  return (
    <main className="min-h-screen bg-[#f5f3fa] px-4 py-8 text-slate-800 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#7155a3]">PPDK USM · Demo</p>
            <h1 className="mt-1 text-3xl font-extrabold text-slate-900">
              {roleTitle} workspace
            </h1>
          </div>
          <Link
            href="/"
            className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
          >
            Log out
          </Link>
        </header>

        <div
          role="note"
          className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
        >
          <strong>Prototype only:</strong> this workspace and its profile
          approvals are stored in this browser. Staff authentication is not
          connected, so this is not secure authorization and must not be used
          with real student data.
        </div>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          {role === 'teacher' && (
            <section className="mb-8 rounded-2xl border border-[#d9c9f0] bg-[#faf8fd] p-5">
              <p className="text-sm font-bold text-[#7155a3]">
                Student picture login
              </p>
              <h2 className="mt-1 text-xl font-extrabold text-slate-900">
                Share the access code
              </h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Students enter this code on the picture-login screen. After it
                is accepted, they can choose their registered picture. They
                can also use it when creating a student account.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <code className="rounded-xl border border-[#d9c9f0] bg-white px-4 py-3 text-xl font-extrabold tracking-[0.18em] text-[#392268]">
                  {teacherCode || 'Loading...'}
                </code>
                <button
                  type="button"
                  onClick={handleRotateTeacherCode}
                  className="min-h-12 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
                >
                  Generate new code
                </button>
              </div>
            </section>
          )}
          {role === 'teacher' && (
            <p className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50 p-5 text-sm leading-6 text-indigo-950">
              You do not need to create student picture profiles here. Students
              can register their own profile with the access code, or enter the
              code on picture login to choose a profile already registered.
            </p>
          )}

          {role === 'admin' && (
            <>
              <div className="mb-6">
                <p className="text-sm font-bold text-[#7155a3]">
                  Student picture login
                </p>
                <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
                  Create and authorize a profile
                </h2>
                <p className="mt-2 text-sm leading-6 text-slate-600">
                  Administrator-managed profiles are available after a student
                  enters the teacher access code.
                </p>
              </div>

              <form
                onSubmit={handleAuthorize}
                className="grid gap-5 rounded-2xl bg-[#faf8fd] p-5 sm:grid-cols-[1fr_auto] sm:items-end"
              >
                <div>
                  <label
                    htmlFor="student-name"
                    className="mb-2 block text-sm font-bold text-slate-700"
                  >
                    Student name
                  </label>
                  <input
                    id="student-name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    required
                    maxLength={60}
                    className="min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base outline-none focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                    placeholder="Enter the learner's name"
                  />
                  <label
                    htmlFor="student-avatar"
                    className="mb-2 mt-4 block text-sm font-bold text-slate-700"
                  >
                    Picture avatar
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
                </div>
                <button
                  type="submit"
                  className="min-h-12 rounded-xl bg-[#5b3b91] px-5 py-3 font-bold text-white hover:bg-[#4d327b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268]"
                >
                  Authorize picture login
                </button>
              </form>
            </>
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

          {role === 'admin' && (
            <div className="mt-8">
            <div className="mb-4 flex items-center justify-between gap-3">
              <h3 className="text-lg font-extrabold text-slate-900">
                Authorized student profiles
              </h3>
              <span className="rounded-full bg-[#f0eafa] px-3 py-1 text-sm font-bold text-[#50367d]">
                {profiles.length}
              </span>
            </div>

            {profiles.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">
                No profiles are authorized yet. Add a student above to enable
                picture login.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {profiles.map((student) => (
                  <li
                    key={student.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-4"
                  >
                    <div className="flex items-center gap-4">
                      <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f5f1fb] text-3xl">
                        {student.avatarUrl}
                      </span>
                      <div>
                        <p className="font-bold text-slate-900">
                          {student.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          Authorized by {student.authorizedBy} ·{' '}
                          {new Date(student.authorizedAt).toLocaleDateString()}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRevoke(student)}
                      className="rounded-xl border border-rose-200 px-4 py-2 text-sm font-bold text-rose-700 hover:bg-rose-50"
                    >
                      Revoke access
                    </button>
                  </li>
                ))}
              </ul>
            )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
