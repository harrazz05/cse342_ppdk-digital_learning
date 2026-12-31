'use client';

import { LinkGoogleAccount } from './google-sign-in';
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
      setData(await classroom(role));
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
      {data && children({ data, refresh })}
    </>
  );
}
