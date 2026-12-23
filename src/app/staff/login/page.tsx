'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { PasswordField, PhoneField } from '@/components/auth/fields';
import { ChangePasswordForm } from '@/components/change-password';
import { OtpInput } from '@/components/otp-input';
import { useDemo } from '@/components/providers';
import { Button, Card, Notice } from '@/components/ui';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { signOut, useSession } from '@/lib/api/session';
import { normalizePhone } from '@/lib/domain/phone';
import { safeNext } from '@/lib/domain/url';
import { useI18n, type Text } from '@/lib/i18n';
import { mutate } from 'swr';

type Step = { kind: 'password' } | { kind: 'code'; challengeId: string; mode: 'sms' | 'fixed' };

/**
 * Staff sign-in: phone number and password, then a code for everyone but cashiers. Someone who signed in with the first
 * password they were given must set their own here before the apps open; the server refuses everything else until then.
 */
function StaffLogin() {
  const { tx, l, n } = useI18n();
  const demo = useDemo();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const { staff, loading, refresh } = useSession();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);

  // Signed in, with a password of their own: go to where this person works, the counter for a cashier and the panel for the rest.
  useEffect(() => {
    if (!loading && staff && !staff.mustChangePassword) router.replace(safeNext(next, staff.role === 'cashier' ? '/cashier/scan' : '/owner'));
  }, [loading, staff, next, router]);

  /** Drops whatever the last person left on this device, then asks who is signed in; the effect above takes them on. */
  const enter = async () => {
    await mutate(() => true, undefined, { revalidate: false });
    await refresh();
    setBusy(false);
  };

  const submitPassword = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) return setError({ bn: 'সঠিক মোবাইল নম্বর দিন', en: 'Enter a valid mobile number' });
    if (!password) return setError({ bn: 'পাসওয়ার্ড লিখুন', en: 'Enter your password' });
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ status: 'ok' } | { status: 'otp_required'; challengeId: string; mode: 'sms' | 'fixed' }>('/api/auth/staff/login', { phone: normalized, password, remember });
      if (r.status === 'ok') return await enter();
      setStep({ kind: 'code', challengeId: r.challengeId, mode: r.mode });
      setCode(['', '', '', '', '', '']);
      setBusy(false);
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  const submitCode = async () => {
    if (step.kind !== 'code') return;
    if (code.some((d) => !d)) return setError({ bn: '৬ সংখ্যার কোডটি পুরো লিখুন', en: 'Enter all 6 digits of the code' });
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/auth/staff/otp', { challengeId: step.challengeId, code: code.join(''), remember });
      await enter();
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  if (staff?.mustChangePassword) {
    return (
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center gap-5 py-6">
        <div>
          <h1 className="font-display text-[clamp(28px,4vw,38px)] font-bold leading-tight">{tx(`স্বাগতম, ${staff.name}`, `Welcome, ${staff.name}`)}</h1>
          <p className="mt-2 text-muted">{tx('প্রথমবার লগইনের পাসওয়ার্ডটি অন্য কেউ দিয়েছিলেন। এখন নিজের একটি পাসওয়ার্ড ঠিক করুন, পরের বার থেকে সেটিই লাগবে।', 'Somebody else chose your first password. Set your own now: you’ll sign in with it from next time.')}</p>
        </div>
        <Card>
          <ChangePasswordForm whose="staff" phone={staff.phone} known={password || undefined} onChanged={() => void refresh()} />
        </Card>
        <Button variant="ghost" className="self-center" onClick={() => void signOut('staff')}>{tx('লগআউট', 'Sign out')}</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col justify-center gap-5 py-6">
      <div>
        <h1 className="font-display text-[clamp(28px,4vw,38px)] font-bold leading-tight">{tx('স্টাফ লগইন', 'Staff sign-in')}</h1>
        <p className="mt-2 text-muted">{tx('ক্যাশিয়ার, ম্যানেজার, ব্রাঞ্চ ওনার ও অ্যাডমিনদের জন্য', 'For cashiers, managers, branch owners and admins')}</p>
      </div>

      <Card className="flex flex-col gap-5">
        {step.kind === 'password' ? (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submitPassword(); }}>
            <PhoneField id="staff-phone" value={phone} onChange={(v) => { setPhone(v); setError(null); }} autoComplete="username" />
            <PasswordField id="staff-password" label={tx('পাসওয়ার্ড', 'Password')} value={password} onChange={(v) => { setPassword(v); setError(null); }} autoComplete="current-password" hint={tx('আগে PIN ব্যবহার করতেন? সেটিই এখন আপনার পাসওয়ার্ড।', 'Used a PIN before? It is your password now.')} error={error ? l(error) : undefined} />
            <label className="flex min-h-11 cursor-pointer items-center gap-3">
              <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5 shrink-0 accent-brand" />
              <span>
                <span className="block font-bold">{tx('এই ডিভাইসে লগইন মনে রাখুন', 'Remember me on this device')}</span>
                <span className="block text-[13px] text-muted">{tx('৩০ দিন লগইন থাকবে। অন্যদের সঙ্গে ভাগ করা ডিভাইসে টিক দেবেন না।', 'Stay signed in for 30 days. Leave it off on a shared device.')}</span>
              </span>
            </label>
            <Button type="submit" size="lg" disabled={busy}>
              <Lock size={18} aria-hidden="true" />
              {busy ? tx('যাচাই হচ্ছে…', 'Checking…') : tx('লগইন', 'Sign in')}
            </Button>
          </form>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void submitCode(); }}>
            <button type="button" onClick={() => { setStep({ kind: 'password' }); setError(null); }} aria-label={tx('পেছনে যান', 'Go back')} className="flex size-11 items-center justify-center rounded-full border border-line bg-surface">
              <ArrowLeft size={20} aria-hidden="true" />
            </button>
            <div>
              <h2 className="font-display text-2xl font-bold">{tx('কোডটি লিখুন', 'Enter the code')}</h2>
              <p className="mt-1 text-muted">{tx(`+880 ${n(phone)} নম্বরে পাঠানো ৬ সংখ্যার কোড। ক্যাশিয়ার ছাড়া সবাইকে দুই ধাপে লগইন করতে হয়।`, `We sent a 6-digit code to +880 ${phone}. Everyone but cashiers signs in in two steps.`)}</p>
            </div>
            {step.mode === 'fixed' && (
              <Notice tone="warn">
                {demo
                  ? tx('ডেমো: কোনো SMS যায়নি। আপনাকে দেওয়া ডেমো কোডটি লিখুন।', 'Demo: no SMS was sent. Enter the demo code you were given.')
                  : tx('ডেভেলপমেন্ট মোড: কোনো SMS যায়নি। .env.local ফাইলের DEV_OTP_CODE কোডটি লিখুন।', 'Development mode: no SMS was sent. Enter the DEV_OTP_CODE from your .env.local file.')}
              </Notice>
            )}
            <OtpInput value={code} onChange={(v) => { setCode(v); setError(null); }} error={error ? l(error) : undefined} />
            <Button type="submit" size="lg" disabled={busy}>{busy ? tx('যাচাই হচ্ছে…', 'Checking…') : tx('যাচাই করুন', 'Verify')}</Button>
          </form>
        )}
      </Card>
      <p className="text-center text-[13px] text-muted">{tx('পাসওয়ার্ড ভুলে গেলে ব্রাঞ্চ ওনার বা অ্যাডমিনকে রিসেট করতে বলুন।', 'Forgot your password? Ask your branch owner or an admin to reset it.')}</p>
    </div>
  );
}

export default function StaffLoginPage() {
  return (
    <Suspense>
      <StaffLogin />
    </Suspense>
  );
}
