'use client';

import { LinkGoogleAccount } from './google-sign-in';
import { readDeviceRoster, refreshDeviceRoster, saveDeviceRoster } from '@/lib/picture-roster';
import Link from 'next/link';
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { cloudEnabled, cloudError, logout } from '@/lib/firebase';
import { classroom, publishMissing, type Classroom } from '@/lib/firestore';

export type Workspace = { data: Classroom; refresh: () => Promise<void> };

export default function CloudWorkspace({ role, children }: {
  role: 'teacher' | 'admin';
  children: (cloud?: Workspace) => ReactNode;
}) {
  const [data, setData] = useState<Classroom>();
  const [message, setMessage] = useState('Checking Firebase access…');
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    setBusy(true);
    try {
      const current = await classroom(role);
      setData(current);
      try {
        refreshDeviceRoster(current);
      } catch {
        setMessage('Could not refresh pictures. Prepare this device again before handing it over.');
        return;
      }
      setMessage('Firestore connected · Fictional classroom data only');
    } catch (error) {
      setData(undefined);
      setMessage(cloudError(error));
    } finally {
      setBusy(false);
    }
  }, [role]);
  useEffect(() => {
    if (!cloudEnabled) return;
    const frame = requestAnimationFrame(() => void refresh());
    return () => cancelAnimationFrame(frame);
  }, [refresh]);

  async function publish() {
    if (!confirm('Publish missing local profiles and activities to this Firebase project? Use fictional data only.')) return;
    setBusy(true);
    try {
      await publishMissing();
      await refresh();
    } catch (error) {
      setMessage(cloudError(error));
    } finally {
      setBusy(false);
    }
  }

  if (!cloudEnabled) return children();
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-4 bg-indigo-50 p-3 text-sm text-indigo-950">
        <span role="status">{message}</span>
        <button className="font-bold underline" disabled={busy} onClick={refresh}>Refresh cloud data</button>
        {data && role === 'admin' && (
          <button className="font-bold underline" disabled={busy} onClick={publish}>Publish missing local profiles and activities</button>
        )}
        {data && <LinkGoogleAccount />}
        <Link href="/" onClick={() => void logout()} className="font-bold underline">Sign out</Link>
      </div>
      {data && <PictureSetup data={data} />}
      {data && children({ data, refresh })}
    </>
  );
}

function PictureSetup({ data }: { data: Classroom }) {
  const [message, setMessage] = useState('');
  const [wholeClass, setWholeClass] = useState(() => {
    try { return readDeviceRoster()?.wholeClass === true; }
    catch { return false; }
  });
  const [checked, setChecked] = useState<string[]>(() => {
    try { return readDeviceRoster()?.students.map(s => s.id) ?? []; }
    catch { return []; }
  });

  return (
    <details className="mx-auto my-3 w-full max-w-4xl rounded-xl border border-indigo-200 bg-white p-4 text-slate-900 print:hidden">
      <summary className="cursor-pointer font-bold">Set up Picture Login on this device</summary>
      <p className="my-3 text-sm">Choose only the learners who use this browser. Save, then sign out before handing over the tablet. An administrator can upload pending results from Sync &amp; QA.</p>
      <label className="mb-3 flex min-h-14 items-center gap-3 rounded-lg bg-purple-100 p-3 font-bold">
        <input type="checkbox" className="size-5" checked={wholeClass}
          onChange={e => { setWholeClass(e.target.checked); setMessage(''); }} />
        All active students in this project, including new students on staff refresh
      </label>
      {data.students.length === 0 && <p>No active students in this classroom.</p>}
      <div className="grid gap-2 sm:grid-cols-2">
        {data.students.map(s => (
          <label key={s.id} className="flex min-h-12 items-center gap-3 rounded-lg bg-indigo-50 p-3">
            <input type="checkbox" className="size-5" disabled={wholeClass} checked={wholeClass || checked.includes(s.id)}
              onChange={e => {
                setMessage('');
                setChecked(e.target.checked ? [...checked, s.id] : checked.filter(id => id !== s.id));
              }} />
            {s.name}
          </label>
        ))}
      </div>
      <button type="button" className="mt-3 min-h-12 rounded-xl bg-indigo-800 px-5 font-bold text-white"
        onClick={() => {
          try {
            saveDeviceRoster(data, wholeClass ? 'all' : checked);
            setMessage('Pictures saved for this browser.');
          } catch {
            setMessage('Unable to save pictures. Check browser storage and try again.');
          }
        }}>Save pictures</button>
      <p role="status">{message}</p>
    </details>
  );
}
