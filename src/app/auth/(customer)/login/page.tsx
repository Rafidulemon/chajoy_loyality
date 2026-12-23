'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { GoogleOption, PasswordField, PhoneField } from '@/components/auth/fields';
import { AuthFrame } from '@/components/auth/frame';
import { OtherRoleNotice } from '@/components/auth/other-role';
import { Button, Notice } from '@/components/ui';
import { api, withQuery } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { newSession, useSession } from '@/lib/api/session';
import { normalizePhone } from '@/lib/domain/phone';
import { landOn } from '@/lib/domain/url';
import { useI18n, type Text } from '@/lib/i18n';

/** Why someone came back from Google without being signed in (?google=…, set by the callback route). */
const GOOGLE_PROBLEM: Record<string, Text> = {
  cancelled: { bn: 'Google দিয়ে লগইন বাতিল করা হয়েছে।', en: 'Signing in with Google was cancelled.' },
  failed: { bn: 'Google দিয়ে লগইন করা যায়নি। আবার চেষ্টা করুন।', en: 'Signing in with Google did not work. Please try again.' },
  off: { bn: 'Google দিয়ে লগইন এখন বন্ধ আছে।', en: 'Signing in with Google is not available right now.' },
};

/** Customer sign-in: phone number and password, or Google. New customers go to /signup, a forgotten password to /forgot-password. */
function LoginForm() {
  const { tx, l } = useI18n();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get('next');
  const { customer, loading } = useSession();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);
  const googleProblem = GOOGLE_PROBLEM[params.get('google') ?? ''];

  // Already signed in on this phone: go straight to the card (or to finishing the setup).
  useEffect(() => {
    if (!loading && customer) router.replace(customer.setupComplete ? landOn(next, '/cards') : '/setup');
  }, [loading, customer, next, router]);

  const signIn = async () => {
    const normalized = normalizePhone(phone);
    if (!normalized) return setError({ bn: 'সঠিক মোবাইল নম্বর দিন, যেমন 1712-345678', en: 'Enter a valid mobile number, like 1712-345678' });
    if (!password) return setError({ bn: 'পাসওয়ার্ড লিখুন', en: 'Enter your password' });
    setBusy(true);
    setError(null);
    try {
      await api.post('/api/auth/login', { phone: normalized, password });
      await newSession(); // the effect above then takes them on
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      <div>
        <h1 className="font-display text-[clamp(28px,4vw,40px)] font-bold leading-tight">{tx('আপনার চা জয় কার্ড, সবসময় সাথে', 'Your ChaJoy card, always with you')}</h1>
        <p className="mt-2 text-base text-muted">{tx('লগইন করুন, স্ট্যাম্প জমান, রিওয়ার্ড নিন।', 'Sign in, collect stamps, get rewards.')}</p>
      </div>
      <OtherRoleNotice here="customer" />
      {googleProblem && <Notice tone="warn">{l(googleProblem)}</Notice>}
      <div className="flex flex-col gap-4">
        <GoogleOption label={tx('Google দিয়ে লগইন করুন', 'Continue with Google')} next={next} />
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void signIn(); }}>
          <PhoneField id="phone" value={phone} onChange={(v) => { setPhone(v); setError(null); }} autoComplete="username" />
          <PasswordField id="password" label={tx('পাসওয়ার্ড', 'Password')} value={password} onChange={(v) => { setPassword(v); setError(null); }} autoComplete="current-password" error={error ? l(error) : undefined} />
          <Link href="/auth/forgot-password" className="self-end text-[15px] font-bold text-ink underline underline-offset-4">{tx('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot your password?')}</Link>
          <Button type="submit" size="lg" disabled={busy}>{busy ? tx('লগইন হচ্ছে…', 'Signing in…') : tx('লগইন', 'Sign in')}</Button>
        </form>
      </div>
      <div className="flex flex-col items-center gap-1 text-center text-[15px]">
        <p className="text-muted">
          {tx('নতুন এসেছেন?', 'New here?')}{' '}
          <Link href={withQuery('/auth/signup', { next })} className="font-bold text-ink underline underline-offset-4">{tx('সাইন আপ করুন', 'Sign up')}</Link>
        </p>
        <p className="text-[13px] text-muted">{tx('আউটলেটে ক্যাশিয়ার আপনাকে যোগ করেছেন? একই নম্বর দিয়ে সাইন আপ করলেই কার্ড পেয়ে যাবেন।', 'Added by our cashier? Sign up with the same number to open your card.')}</p>
      </div>
    </AuthFrame>
  );
}

// useSearchParams needs a Suspense boundary so the page can still be built.
export default function LoginPage() {
  return (
    <Suspense>
      <LoginForm />
    </Suspense>
  );
}
