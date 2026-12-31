'use client';

import CloudWorkspace, { type Workspace } from './cloud-workspace';
import { logout } from '@/lib/firebase';
import Link from 'next/link';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { DEMO_STAFF_ACCOUNTS } from '@/lib/demo-staff-accounts';
import {
  authorizeProfile,
  getAuthorizedProfiles,
  revokeProfile,
  subscribeToTeacherDashboard,
  type AuthorizedStudent,
  type StaffRole,
} from '@/lib/teacher-dashboard-data';

const STUDENT_AVATARS = ['🦋', '🦁', '🐼', '🐬', '🐸', '🐰', '🐢', '🦉'];

export default function StaffProfileManager({
  role,
  embedded = false,
}: {
  role: StaffRole;
  embedded?: boolean;
}) {
  return (
    <CloudWorkspace role={role}>
      {(cloud) => <Profiles role={role} cloud={cloud} embedded={embedded} />}
    </CloudWorkspace>
  );
}

function Profiles({
  role,
  cloud,
  embedded,
}: {
  role: StaffRole;
  cloud?: Workspace;
  embedded: boolean;
}) {
  const [localProfiles, setProfiles] = useState<AuthorizedStudent[]>([]);
  const profiles = cloud?.data.students ?? localProfiles;
  const [name, setName] = useState('');
  const [avatarUrl, setAvatarUrl] = useState(STUDENT_AVATARS[0]);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  const refreshProfiles = useCallback(() => {
    try {
      setProfiles(getAuthorizedProfiles());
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
    if (cloud) return;
    const frameId = window.requestAnimationFrame(refreshProfiles);
    const unsubscribe = subscribeToTeacherDashboard(refreshProfiles);
    return () => {
      window.cancelAnimationFrame(frameId);
      unsubscribe();
    };
  }, [refreshProfiles, cloud]);

  function handleAuthorize(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      authorizeProfile(name, avatarUrl, role);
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

  function handleRevoke(student: { id: string; name: string }) {
    if (!window.confirm(`Remove ${student.name} from picture login?`)) return;
    try {
      revokeProfile(student.id);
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

  return (
    <div className={embedded ? 'text-slate-800' : 'min-h-screen bg-[#f5f3fa] px-4 py-8 text-slate-800 sm:px-8'}>
      <div className="mx-auto max-w-4xl">
        {!embedded && (
          <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-sm font-bold text-[#7155a3]">PPDK USM · Demo</p>
              <h1 className="mt-1 text-3xl font-extrabold text-slate-900">
                {roleTitle} workspace
              </h1>
            </div>
            <Link
              href="/"
              onClick={() => void logout()}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-bold text-slate-700 hover:bg-slate-50"
            >
              Log out
            </Link>
          </header>
        )}

        <div
          role="note"
          className="mb-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm leading-6 text-amber-950"
        >
          {cloud ? 'Cloud profiles require linked Firebase accounts. Staff IDs only unlock local picture login.' :
            'Local demo only. Use fictional student data.'}
        </div>

        <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <section className="mb-8 rounded-2xl border border-[#d9c9f0] bg-[#faf8fd] p-5">
            <p className="text-sm font-bold text-[#7155a3]">
              {roleTitle} IDs
            </p>
            <h2 className="mt-1 text-xl font-extrabold text-slate-900">
              Share a {roleTitle.toLowerCase()} ID
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-600">
              {role === 'teacher'
                ? 'Students can enter a teacher or administrator ID to unlock picture login. A teacher ID is also required to create a student account.'
                : 'Students can enter a teacher or administrator ID to unlock picture login.'}
            </p>
            <ul className="mt-4 flex flex-wrap gap-3">
              {DEMO_STAFF_ACCOUNTS.filter((account) => account.role === role).map(
                (account) => (
                  <li key={account.staffId}>
                    <code className="inline-block rounded-xl border border-[#d9c9f0] bg-white px-4 py-3 text-xl font-extrabold text-[#392268]">
                      {account.staffId}
                    </code>
                  </li>
                )
              )}
            </ul>
          </section>
          {cloud && role === 'teacher' && (
            <ul className="mb-4">
              {profiles.map(s => <li className="p-2" key={s.id}>{s.avatarUrl} {s.name} · {s.id}</li>)}
            </ul>
          )}
          {role === 'teacher' && (
            <p className="mb-6 rounded-2xl border border-indigo-200 bg-indigo-50 p-5 text-sm leading-6 text-indigo-950">
              You do not need to create student picture profiles here. Students
              can register their own profile with a teacher ID, or use any
              teacher/admin ID on picture login to choose a registered profile.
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
                  enters any teacher or administrator ID on picture login.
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
                          {'authorizedBy' in student ? `Authorized by ${student.authorizedBy} · ${new Date(student.authorizedAt).toLocaleDateString()}` : student.id}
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
        {cloud && (
          <section className="mt-6 rounded-3xl bg-white p-6">
            <h2 className="text-xl font-bold">Activity results ({cloud.data.results.length})</h2>
            {cloud.data.results.map(row => (
              <p key={row.recordId} className="border-b border-slate-200 py-3">
                <strong>{profiles.find(s => s.id === row.studentId)?.name ?? row.studentId}</strong>
                {' · '}{cloud.data.activities.find(a => a.id === row.activityId)?.title ?? row.activityId}
                {' · '}{row.accuracy}% · {row.attempts} attempts · {row.completionTimeSec}s · {row.starsEarned} stars
                {' · '}{new Date(row.createdAt).toLocaleString()}
              </p>
            ))}
          </section>
        )}
      </div>
    </div>
  );
}
