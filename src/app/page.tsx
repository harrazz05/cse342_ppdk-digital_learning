'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { getPendingRecords, initializeData, syncPendingRecords } from '@/lib/data';

function LearningScene() {
  return (
    <svg aria-hidden="true" viewBox="0 0 480 210" className="w-full" fill="none">
      <circle cx="375" cy="64" r="40" fill="#ffce50" />
      <path fill="white" d="M28 83a19 19 0 0 1 20-19 30 30 0 0 1 58 4 16 16 0 0 1 18 15zM342 93a20 20 0 0 1 23-18 28 28 0 0 1 54-3 21 21 0 0 1 25 21z"/>
      <path fill="#76d8b2" d="M0 120Q145 108 274 210H0z"/>
      <path fill="#49c799" d="M480 112Q355 106 180 210h300z"/>
      <path fill="#139380" d="M0 171Q105 143 241 180T480 165v45H0z"/>
      <ellipse cx="239" cy="181" rx="126" ry="12" fill="#116766" opacity=".55"/>
      <g stroke="#173866" strokeWidth="6" strokeLinejoin="round" strokeLinecap="round">
        <path fill="#4086fa" d="M120 55q64-8 120 19 58-27 120-19v121q-70-10-120 7-50-17-120-7z"/>
        <path fill="#fffdf3" d="M132 38q60-8 108 24 48-32 108-24v122q-60-10-108 17-48-27-108-17z"/>
        <path d="M240 64v109" stroke="#d9d9cc" strokeWidth="4"/>
        <path fill="#ff806b" d="M282 44v44l15-13 14 9V37z" strokeWidth="4"/>
        <path d="M224 126q16 20 32 0"/>
      </g>
      <g fill="#173866"><ellipse cx="197" cy="105" rx="7" ry="10"/><ellipse cx="283" cy="105" rx="7" ry="10"/></g>
      <g fill="#ffad95"><ellipse cx="177" cy="123" rx="13" ry="7"/><ellipse cx="303" cy="123" rx="13" ry="7"/></g>
      <path fill="#ffb72f" d="m175 0 6 14 15 5-15 6-6 15-6-15-15-6 15-5zM78 106l6 14 14 6-14 5-6 15-5-15-15-5 15-6z"/>
    </svg>
  );
}

const focus = 'focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-blue-800';

export default function Home() {
  const [online, setOnline] = useState<boolean | null>(null);
  const [pending, setPending] = useState<number | null>(null);
  const [message, setMessage] = useState('');

  const refresh = useCallback((sync: boolean, manual = false) => {
    const connected = navigator.onLine;
    setOnline(connected);
    try {
      initializeData();
      setPending(getPendingRecords().length);
      if (!sync || !connected) {
        setMessage('');
        return;
      }
      try {
        const saved = syncPendingRecords();
        const remaining = getPendingRecords().length;
        setPending(remaining);
        if (remaining) setMessage('Some results are still waiting. Try again.');
        else if (saved) setMessage(`Synced ${saved} ${saved === 1 ? 'result' : 'results'} on this device.`);
        else setMessage(manual ? 'All results are up to date.' : '');
      } catch {
        setMessage('Sync failed. Results are still on this device. Try again.');
      }
    } catch {
      setPending(null);
      setMessage('Cannot read or initialise local data. Check browser storage before playing.');
    }
  }, []);

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'PPDK USM Digital Learning Platform';
    const reconnect = () => refresh(true);
    const update = () => refresh(false);
    const frame = window.requestAnimationFrame(reconnect);
    window.addEventListener('online', reconnect);
    window.addEventListener('offline', update);
    window.addEventListener('storage', update);
    window.addEventListener('pageshow', reconnect);
    return () => {
      document.title = previousTitle;
      window.cancelAnimationFrame(frame);
      window.removeEventListener('online', reconnect);
      window.removeEventListener('offline', update);
      window.removeEventListener('storage', update);
      window.removeEventListener('pageshow', reconnect);
    };
  }, [refresh]);

  return (
    <main className="flex min-h-dvh flex-1 flex-col bg-[#f6f9ff] px-5 py-6 font-sans text-[#142f54] sm:px-10 sm:py-9">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <svg aria-hidden="true" viewBox="0 0 48 48" className="size-12 shrink-0">
            <rect width="48" height="48" rx="15" fill="#174eb6"/>
            <circle cx="24" cy="14" r="5" fill="#ffcf51"/>
            <path d="M9 18q9 0 14 6v15q-5-6-14-6zM39 18q-9 0-14 6v15q5-6 14-6z" fill="white"/>
          </svg>
          <p className="text-xl font-black leading-tight">PPDK USM <span className="block text-sm font-medium text-slate-600">Digital Learning Platform</span></p>
        </div>
        <span role="status" className={`flex shrink-0 items-center gap-2 rounded-full px-3 py-2 text-sm font-bold ${online ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-950'}`}>
          <span className="size-2.5 rounded-full bg-current" />
          {online === null ? 'Checking' : online ? 'Online' : 'Offline'}
        </span>
      </header>

      <div className="mx-auto my-auto w-full max-w-4xl py-10">
        <h1 className="text-center text-4xl font-extrabold tracking-tight sm:text-5xl">Welcome!</h1>
        <p className="mt-3 text-center text-xl text-slate-600">Choose your role to begin.</p>
        <nav aria-label="Choose your role" className="mt-8 grid gap-5 sm:grid-cols-[1.2fr_1fr] sm:grid-rows-2 sm:gap-6">
          <Link href="/student" className={`${focus} group row-span-2 flex flex-col justify-between overflow-hidden rounded-3xl border-2 border-blue-800 bg-sky-100 shadow-[0_6px_0_#163880] hover:bg-sky-200`}>
            <div className="mt-auto w-full pt-5"><LearningScene /></div>
            <div className="flex items-center justify-between gap-2 bg-blue-800 p-6 text-white group-hover:bg-blue-900 sm:p-8">
              <div><h2 className="text-3xl font-bold sm:text-4xl">Student</h2><p className="mt-1 text-lg">Play and learn</p></div>
              <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-yellow-300 text-3xl font-bold text-blue-950">→</span>
            </div>
          </Link>
          {[
            { role: 'Teacher', path: '/teacher', caption: 'View progress', style: 'border-emerald-500 bg-emerald-50 shadow-[0_5px_0_#109776] hover:bg-emerald-100', icon: 'M3 4h26v18H3zM16 22v6m-6 0h12M9 16l5-5 4 4 6-6' },
            { role: 'Admin', path: '/admin', caption: 'Manage profiles', style: 'border-violet-400 bg-violet-50 shadow-[0_5px_0_#8654cf] hover:bg-violet-100', icon: 'M21 10a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM5 27a11 9 0 0 1 22 0Z' },
          ].map(({ role, path, caption, style, icon }) => (
            <Link key={path} href={path} className={`${focus} ${style} flex min-h-28 items-center gap-3 rounded-3xl border-2 p-4 lg:gap-5 lg:p-7`}>
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-white lg:size-16">
                <svg aria-hidden="true" viewBox="0 0 32 32" className="size-8" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.4"><path d={icon}/></svg>
              </span>
              <div><h2 className="text-2xl font-bold lg:text-3xl">{role}</h2><p className="mt-1 text-slate-700">{caption}</p></div>
              <span aria-hidden="true" className="ml-auto text-3xl">→</span>
            </Link>
          ))}
        </nav>
      </div>

      <footer className="mx-auto w-full max-w-4xl border-t border-slate-300 pt-4 text-sm text-slate-700">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-bold">{pending === null ? 'Pending count unavailable' : `${pending} pending`}</p>
            <p>Simulated sync · This device only</p>
          </div>
          <button type="button" disabled={!online} onClick={() => refresh(true, true)}
            className={`${focus} min-h-12 cursor-pointer rounded-xl border border-slate-400 bg-white px-5 font-bold hover:bg-blue-50 disabled:cursor-default disabled:bg-slate-100 disabled:text-slate-600`}>
            Sync now
          </button>
        </div>
        <p role="status" className="mt-2 min-h-5">{message || (online === false && 'Sync will retry when you reconnect.')}</p>
      </footer>
    </main>
  );
}
