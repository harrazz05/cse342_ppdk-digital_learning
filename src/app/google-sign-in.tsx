'use client';

import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { canLinkGoogle, linkGoogle, loginWithGoogle, signInMessage, type Role } from '@/lib/firebase';

export function GoogleSignIn({ role, disabled, onBusy, onError }: {
  role: Role;
  disabled: boolean;
  onBusy: (busy: boolean) => void;
  onError: (message: string) => void;
}) {
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function start() {
    if (disabled || pending) return;
    setPending(true);
    onBusy(true);
    onError('');
    try {
      const account = await loginWithGoogle(role);
      router.replace('/' + account.role);
    } catch (error) {
      onError(signInMessage(error));
    } finally {
      setPending(false);
      onBusy(false);
    }
  }

  return (
    <div className="mt-5">
      <div aria-hidden="true" className="mb-4 flex items-center gap-3 text-sm text-slate-500">
        <span className="h-px flex-1 bg-slate-300" />or<span className="h-px flex-1 bg-slate-300" />
      </div>
      <button type="button" onClick={start} disabled={disabled || pending} aria-busy={pending}
        style={{ fontFamily: 'Roboto, Arial, sans-serif' }}
        className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-xl border border-[#747775] bg-white px-3 py-3 text-sm font-medium text-[#1f1f1f] hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#392268] disabled:cursor-wait disabled:opacity-70">
        <Image src="/google.svg" width={20} height={20} alt="" unoptimized />
        <span aria-live="polite">{pending ? 'Signing in…' : 'Continue with Google'}</span>
      </button>
    </div>
  );
}

export function LinkGoogleAccount() {
  const [available, setAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    const frame = requestAnimationFrame(() => setAvailable(canLinkGoogle()));
    return () => cancelAnimationFrame(frame);
  }, []);

  async function connect() {
    if (!confirm('The Google account you choose will be able to sign in to this profile. Only link your own account. Continue?')) return;
    setBusy(true);
    try {
      await linkGoogle();
      setAvailable(false);
      setMessage('Google account linked. You can now sign in with either method.');
    } catch (error) {
      setMessage(signInMessage(error));
    } finally {
      setBusy(false);
    }
  }

  if (!available && !message) return null;
  return (
    <div className="text-sm text-indigo-950">
      {available && <button type="button" disabled={busy} onClick={connect}
        className="min-h-11 font-bold underline focus-visible:outline-2">
        {busy ? 'Linking…' : 'Link Google account'}
      </button>}
      <span role="status">{message}</span>
    </div>
  );
}
