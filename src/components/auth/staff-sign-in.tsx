'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { PasswordField, PhoneField } from './fields';
import { OtherRoleNotice } from './other-role';
import { ChangePasswordForm } from '../change-password';
import { OtpInput } from '../otp-input';
import { useDemo } from '../providers';
import { Button, ButtonLink, Notice } from '../ui';
import { api, isApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { newSession, signOut, useSession } from '@/lib/api/session';
import { normalizePhone } from '@/lib/domain/phone';
import { landOn } from '@/lib/domain/url';
import { useI18n, type Text } from '@/lib/i18n';
import { forgetPush } from '@/lib/push';

type Step = { kind: 'password' } | { kind: 'code'; challengeId: string; mode: 'sms' | 'fixed' };

/** Which sign-in page this is: the counter's, for anyone who works it, or the management panel's, which turns a cashier away. */
export type Door = 'cashier' | 'admin';
const HOME: Record<Door, string> = { cashier: '/cashier/scan', admin: '/admin' };

/**
 * Staff sign-in, shared by /auth/cashier and /auth/admin: phone number and password, then a code for everyone but cashiers.
 * Someone who signed in with the first password they were given must set their own here before the apps open; the server
 * refuses everything else until then.
 */
export function StaffSignIn({ door, title, subtitle }: { door: Door; title: string; subtitle: string }) {
  const { tx, l, n } = useI18n();
  const demo = useDemo();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const { staff, customer, loading, refresh } = useSession();
  const [step, setStep] = useState<Step>({ kind: 'password' });
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [code, setCode] = useState(['', '', '', '', '', '']);
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);
  /** A cashier at the management door: the right password, the wrong page. */
  const [cashierHere, setCashierHere] = useState(false);

  // Signed in, with a password of their own: on to the counter or the panel. A cashier only ever has the counter.
  useEffect(() => {
    if (!loading && staff && !staff.mustChangePassword) router.replace(landOn(next, HOME[staff.role === 'cashier' ? 'cashier' : door]));
  }, [loading, staff, next, router, door]);

  /** Signed in: a customer who was signed in here is out now, so their notifications stop too. The effect above goes on. */
  const enter = async () => {
    if (customer) await forgetPush().catch(() => undefined);
    await newSession();
    setBusy(false);
  };

  const submitPassword = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) return setError({ bn: 'সঠিক মোবাইল নম্বর দিন', en: 'Enter a valid mobile number' });
    if (!password) return setError({ bn: 'পাসওয়ার্ড লিখুন', en: 'Enter your password' });
    setBusy(true);
    setError(null);
    try {
      const r = await api.post<{ status: 'ok' } | { status: 'otp_required'; challengeId: string; mode: 'sms' | 'fixed' }>('/api/auth/staff/login', { phone: normalized, password, remember, door });
      if (r.status === 'ok') return await enter();
      setStep({ kind: 'code', challengeId: r.challengeId, mode: r.mode });
      setCode(['', '', '', '', '', '']);
      setBusy(false);
    } catch (e) {
      setError(errorText(e));
      setCashierHere(isApiError(e) && e.code === 'USE_CASHIER_SIGN_IN');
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

  const heading = (big: string, text: string) => (
    <div>
      <h1 className="font-display text-[clamp(28px,4vw,38px)] font-bold leading-tight">{big}</h1>
      <p className="mt-2 text-muted">{text}</p>
    </div>
  );

  if (staff?.mustChangePassword) {
    return (
      <div className="flex flex-col gap-6">
        {heading(tx(`স্বাগতম, ${staff.name}`, `Welcome, ${staff.name}`), tx('প্রথমবার লগইনের পাসওয়ার্ডটি অন্য কেউ দিয়েছিলেন। এখন নিজের একটি পাসওয়ার্ড ঠিক করুন, পরের বার থেকে সেটিই লাগবে।', 'Somebody else chose your first password. Set your own now: you’ll sign in with it from next time.'))}
        <ChangePasswordForm whose="staff" phone={staff.phone} known={password || undefined} onChanged={() => void refresh()} />
        <Button variant="ghost" size="sm" className="self-start" onClick={() => void signOut('staff')}>{tx('লগআউট', 'Sign out')}</Button>
      </div>
    );
  }

  if (step.kind === 'code') {
    return (
      <form className="flex flex-col gap-6" onSubmit={(e) => { e.preventDefault(); void submitCode(); }}>
        <button type="button" onClick={() => { setStep({ kind: 'password' }); setError(null); }} aria-label={tx('পেছনে যান', 'Go back')} className="flex size-11 items-center justify-center rounded-full border border-line bg-surface">
          <ArrowLeft size={20} aria-hidden="true" />
        </button>
        {heading(tx('কোডটি লিখুন', 'Enter the code'), tx(`+880 ${n(phone)} নম্বরে পাঠানো ৬ সংখ্যার কোড`, `The 6-digit code sent to +880 ${phone}`))}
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
    );
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void submitPassword(); }}>
      {heading(title, subtitle)}
      <OtherRoleNotice here="staff" />
      <PhoneField id="staff-phone" value={phone} onChange={(v) => { setPhone(v); setError(null); setCashierHere(false); }} autoComplete="username" />
      <PasswordField id="staff-password" label={tx('পাসওয়ার্ড', 'Password')} value={password} onChange={(v) => { setPassword(v); setError(null); setCashierHere(false); }} autoComplete="current-password" error={error ? l(error) : undefined} />
      {cashierHere && <ButtonLink href="/auth/cashier" variant="secondary">{tx('ক্যাশিয়ার লগইনে যান', 'Go to the cashier sign-in')}</ButtonLink>}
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
  );
}
