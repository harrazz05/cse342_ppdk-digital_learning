'use client';

import { GoogleSignIn } from './google-sign-in';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { cloudEnabled, cloudError, login, logout, signInMessage } from '@/lib/firebase';
import { DEMO_STAFF_ACCOUNTS, matchesDemo } from '@/lib/demo-staff-accounts';
import {
  getPendingRecords,
  initializeData,
  syncPendingRecords, watchQueue,
} from '@/lib/data';

type Role = 'student' | 'teacher' | 'admin';

const ROLES: { id: Role; label: string; icon: string }[] = [
  { id: 'student', label: 'Student', icon: '🌈' },
  { id: 'teacher', label: 'Teacher', icon: '📚' },
  { id: 'admin', label: 'Administrator', icon: '🔐' },
];

export default function Home() {
  const router = useRouter();
  const [online, setOnline] = useState<boolean | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [syncMessage, setSyncMessage] = useState('');
  const [role, setRole] = useState<Role>('student');
  const [staffNotice, setStaffNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async (sync: boolean, manual = false) => {
    const connected = navigator.onLine;
    setOnline(connected);
    try {
      initializeData();
      setPending(getPendingRecords().length);
      if (!sync || !connected) {
        if (!connected) setSyncMessage('');
        return;
      }

      try {
        setBusy(true);
        const saved = await syncPendingRecords(manual);
        const remaining = getPendingRecords().length;
        setPending(remaining);
        if (remaining > 0) {
          setSyncMessage('Some results are still waiting. Try again.');
        } else if (saved > 0) {
          setSyncMessage(
            `Synced ${saved} ${saved === 1 ? 'result' : 'results'} on this device.`
          );
        } else {
          setSyncMessage(manual ? 'All results are up to date.' : '');
        }
      } catch (error) {
        setSyncMessage(cloudError(error));
      } finally {
        setBusy(false);
      }
    } catch {
      setPending(null);
      setSyncMessage(
        'Cannot read or initialize local data. Check browser storage before playing.'
      );
    }
  }, []);

  useEffect(() => {
    const stop = watchQueue();
    const feedback = (e: Event) => setSyncMessage((e as CustomEvent<string>).detail);
    window.addEventListener('ppdk-sync', feedback);
    const reconnect = () => refresh(false);
    const update = () => refresh(false);
    const frameId = window.requestAnimationFrame(reconnect);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', update);
    window.addEventListener('storage', update);
    window.addEventListener('pageshow', reconnect);
    return () => {
      stop();
      window.removeEventListener('ppdk-sync', feedback);
      window.cancelAnimationFrame(frameId);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', update);
      window.removeEventListener('storage', update);
      window.removeEventListener('pageshow', reconnect);
    };
  }, [refresh]);

  async function handleStaffSignIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || (role !== 'teacher' && role !== 'admin')) return;

    const formData = new FormData(event.currentTarget);
    const email = String(formData.get('identity') ?? '')
      .trim()
      .toLocaleLowerCase();
    const password = String(formData.get('password') ?? '');
    if (cloudEnabled) {
      setBusy(true);
      try {
        await login(email, password, role);
        router.push('/' + role);
      } catch (error) {
        setStaffNotice(signInMessage(error));
      } finally {
        setBusy(false);
      }
      return;
    }
    const account = DEMO_STAFF_ACCOUNTS.find(
      (demoAccount) => demoAccount.email === email
    );

    if (!account || !(await matchesDemo(account, password))) {
      setStaffNotice('Email or password is incorrect. Use a demo account below.');
      return;
    }

    if (account.role !== role) {
      setStaffNotice(
        `This email belongs to a ${account.role}. Select the ${account.role} role to continue.`
      );
      return;
    }

    setStaffNotice('');
    router.push(account.role === 'teacher' ? '/teacher' : '/admin');
  }

  function selectRole(nextRole: Role) {
    setRole(nextRole);
    setStaffNotice('');
  }

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-5 bg-[#f5f3fa] px-4 py-5 text-slate-800 sm:px-8">
      <header className="flex w-full max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-[#392268] text-2xl text-white">
            ✦
          </span>
          <p className="text-lg font-extrabold leading-tight text-slate-900">
            PPDK USM
            <span className="block text-xs font-medium text-slate-600">
              Digital Learning Platform
            </span>
          </p>
        </div>
        <span
          role="status"
          className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm font-bold ${
            online
              ? 'bg-emerald-100 text-emerald-900'
              : 'bg-amber-100 text-amber-950'
          }`}
        >
          <span className="h-2.5 w-2.5 rounded-full bg-current" />
          {online === null ? 'Checking' : online ? 'Online' : 'Offline'}
        </span>
      </header>

      <div className="grid w-full max-w-6xl overflow-hidden rounded-[2rem] bg-white shadow-[0_24px_80px_-32px_rgba(54,35,92,0.3)] md:min-h-[690px] md:grid-cols-[0.88fr_1.12fr]">
        <aside className="relative flex min-h-64 flex-col justify-between overflow-hidden bg-[#392268] p-8 text-white sm:p-10 md:p-12">
          <div className="absolute -right-20 -top-20 h-64 w-64 rounded-full border-[36px] border-white/5" />
          <div className="absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-[#f5a85a]/10" />

          <div className="relative">
            <div className="mb-12 flex items-center gap-3 md:mb-20">
              <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white text-2xl text-[#392268]">
                ✦
              </span>
              <div>
                <p className="text-sm font-bold tracking-wide">PPDK USM</p>
                <p className="text-xs text-white/70">Digital Learning</p>
              </div>
            </div>

            <p className="mb-4 text-sm font-bold uppercase tracking-[0.18em] text-[#ffd194]">
              Learn at your own pace
            </p>
            <h1 className="max-w-md text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">
              A brighter way to learn, every day.
            </h1>
            <p className="mt-5 max-w-sm text-base leading-7 text-white/75">
              A welcoming space for learning, progress, and little
              achievements—made for every learner.
            </p>
          </div>

          <div className="relative mt-10 flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 p-4">
            <span className="text-3xl" aria-hidden="true">
              ⭐
            </span>
            <p className="text-sm leading-6 text-white/85">
              Every step forward is worth celebrating.
            </p>
          </div>
        </aside>

        <section className="flex flex-col justify-center p-6 sm:p-10 md:p-12">
          <div className="mb-8">
            <p className="text-sm font-semibold text-[#7155a3]">Welcome</p>
            <h2 className="mt-1 text-3xl font-extrabold tracking-tight text-slate-900">
              Sign in to your space
            </h2>
            <p className="mt-2 text-sm leading-6 text-slate-500">
              Choose how you use the learning platform.
            </p>
          </div>

          <div
            aria-label="Choose your role"
            className="mb-8 grid grid-cols-3 gap-2 sm:gap-3"
            role="group"
          >
            {ROLES.map((item) => {
              const isSelected = role === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={busy}
                  aria-pressed={isSelected}
                  onClick={() => selectRole(item.id)}
                  className={`flex min-h-24 flex-col items-center justify-center gap-2 rounded-2xl border-2 px-2 py-3 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#7155a3] ${
                    isSelected
                      ? 'border-[#7155a3] bg-[#f5f1fb] text-[#392268]'
                      : 'border-slate-200 bg-white text-slate-600 hover:border-[#c5b7df] hover:bg-slate-50'
                  }`}
                >
                  <span className="text-2xl" aria-hidden="true">
                    {item.icon}
                  </span>
                  <span className="text-xs font-bold sm:text-sm">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>

          {role === 'student' ? (
            <div className="rounded-3xl border border-[#e9e2f4] bg-[#faf8fd] p-6 sm:p-7">
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#eee7f8] text-3xl">
                🧩
              </div>
              <h3 className="text-xl font-extrabold text-slate-900">
                Student sign in
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                Choose the sign-in option that works best for you.
              </p>
              <div inert={busy} className="mt-6 grid gap-3 sm:grid-cols-2">
                <Link
                  href="/student/account"
                  className="flex min-h-20 flex-col justify-center rounded-2xl bg-[#5b3b91] px-5 py-3 text-left text-white shadow-[0_5px_0_0_#392268] transition hover:bg-[#4d327b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268] active:translate-y-1 active:shadow-none"
                >
                  <span className="font-bold">
                    Username &amp; password
                  </span>
                  <span className="mt-1 text-xs text-white/80">
                    Sign in or create an account
                  </span>
                </Link>
                <Link
                  href="/student" onClick={() => void logout().catch(() => {})}
                  className="flex min-h-20 flex-col justify-center rounded-2xl border-2 border-[#7155a3] bg-white px-5 py-3 text-left text-[#392268] transition hover:bg-[#f5f1fb] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268]"
                >
                  <span className="font-bold">Picture login</span>
                  <span className="mt-1 text-xs text-slate-600">
                    Tap your authorized picture
                  </span>
                </Link>
              </div>
              <GoogleSignIn role="student" disabled={busy} onBusy={setBusy} onError={setStaffNotice} />
              {staffNotice && <p role="alert" className="mt-3 text-sm text-rose-800">{staffNotice}</p>}
              <p className="mt-4 text-center text-xs text-slate-500">
                {cloudEnabled ? 'Use your linked Firebase email for cloud sync. Picture login works locally.' : 'New account? Ask your teacher for a signup code.'}
              </p>
            </div>
          ) : (
            <form
              key={role}
              onSubmit={handleStaffSignIn}
              className="rounded-3xl border border-slate-200 bg-white p-6 sm:p-7"
            >
              <div className="mb-6">
                <h3 className="text-xl font-extrabold text-slate-900">
                  {role === 'teacher' ? 'Teacher sign in' : 'Administrator sign in'}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  Sign in with an email account assigned to this role.
                </p>
              </div>

              <label
                htmlFor="staff-identity"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Email
              </label>
              <input
                id="staff-identity"
                name="identity"
                type="email"
                autoComplete="username"
                required
                className="mb-5 min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base outline-none transition placeholder:text-slate-400 focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                placeholder="name@ppdk-usm.test"
              />

              <label
                htmlFor="staff-password"
                className="mb-2 block text-sm font-semibold text-slate-700"
              >
                Password
              </label>
              <input
                id="staff-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                className="min-h-12 w-full rounded-xl border border-slate-300 px-4 text-base outline-none transition placeholder:text-slate-400 focus:border-[#7155a3] focus:ring-4 focus:ring-[#7155a3]/15"
                placeholder="Enter your password"
              />

              <button
                type="submit" disabled={busy}
                className="mt-6 min-h-14 w-full rounded-2xl bg-[#5b3b91] px-5 py-3 text-base font-bold text-white transition hover:bg-[#4d327b] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268]"
              >
                Sign in as {role === 'teacher' ? 'teacher' : 'administrator'}
              </button>
              <GoogleSignIn role={role} disabled={busy} onBusy={setBusy} onError={setStaffNotice} />
              {staffNotice && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl bg-rose-50 p-3 text-sm leading-5 text-rose-800"
                >
                  {staffNotice}
                </p>
              )}
              {!cloudEnabled && <><details className="mt-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <summary className="cursor-pointer text-sm font-bold text-slate-700">
                  Demo {role} email accounts
                </summary>
                <ul className="mt-3 space-y-3 text-xs text-slate-600">
                  {DEMO_STAFF_ACCOUNTS.filter(
                    (account) => account.role === role
                  ).map((account) => (
                    <li key={account.email} className="rounded-lg bg-white p-3">
                      <p>
                        Staff ID: <code className="font-bold">{account.staffId}</code>
                      </p>
                      <p>
                        Email: <code className="font-bold">{account.email}</code>
                      </p>

                    </li>
                  ))}
                </ul>
              </details>
              <p className="mt-4 rounded-xl bg-amber-50 p-3 text-xs leading-5 text-amber-900">
                These are fictional demo accounts only; no real mailboxes are
                created. Credentials are checked in the browser and are not
                secure for production.
              </p></>}
            </form>
          )}

          <p className="mt-7 text-center text-xs text-slate-400">
            PPDK USM · Digital Learning Platform
          </p>
        </section>
      </div>
      <footer className="w-full max-w-6xl border-t border-slate-300 pt-4 text-sm text-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold">
              {pending === null
                ? 'Pending count unavailable'
                : `${pending} pending`}
            </p>
            <p>{cloudEnabled ? 'Firebase · Sign in to sync' : 'Firebase not configured · Local only'}</p>
          </div>
          <button
            type="button"
            disabled={!online || busy}
            onClick={() => refresh(true, true)}
            className="min-h-12 cursor-pointer rounded-xl border border-slate-400 bg-white px-5 font-bold hover:bg-indigo-50 disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-600"
          >
            {busy ? 'Working…' : 'Sync now'}
          </button>
        </div>
        <p role="status" className="mt-2 min-h-5">
          {syncMessage ||
            (online === false && 'Sync will retry when you reconnect.')}
        </p>
      </footer>
    </main>
  );
}
