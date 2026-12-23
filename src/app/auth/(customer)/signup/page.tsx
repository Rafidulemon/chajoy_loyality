'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { GoogleOption, PhoneField } from '@/components/auth/fields';
import { AuthFrame, LegalNote } from '@/components/auth/frame';
import { OtherRoleNotice } from '@/components/auth/other-role';
import { PhoneCodeStep, usePhoneCode } from '@/components/auth/phone-code';
import { Button } from '@/components/ui';
import { api, withQuery } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { newSession, useSession } from '@/lib/api/session';
import { landOn } from '@/lib/domain/url';
import { useI18n } from '@/lib/i18n';

/**
 * Signing up, with Google or with a phone number and a code sent to it. Both lead to the first-time setup (/setup). A number a
 * cashier already added gets that card; one that is fully set up is simply signed in.
 */
function SignUpForm() {
  const { tx, l, lang } = useI18n();
  const router = useRouter();
  const next = useSearchParams().get('next');
  const { customer, loading } = useSession();
  const code = usePhoneCode();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!loading && customer) router.replace(customer.setupComplete ? landOn(next, '/cards') : '/setup');
  }, [loading, customer, next, router]);

  const verify = async (typed = code.readCode()) => {
    if (!typed || !code.challenge || busy) return;
    setBusy(true);
    try {
      await api.post('/api/auth/otp/verify', { challengeId: code.challenge.challengeId, code: typed, language: lang });
      await newSession(); // the effect above then takes them on
    } catch (e) {
      code.setCodeError(errorText(e));
      setBusy(false);
    }
  };

  if (code.challenge) {
    return (
      <AuthFrame>
        <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
          <PhoneCodeStep code={code} onBack={code.restart} onComplete={(typed) => void verify(typed)}>
            <Button type="submit" size="lg" disabled={busy}>{busy ? tx('যাচাই হচ্ছে…', 'Checking…') : tx('যাচাই করুন', 'Verify')}</Button>
          </PhoneCodeStep>
        </form>
      </AuthFrame>
    );
  }

  return (
    <AuthFrame>
      <div>
        <h1 className="font-display text-[clamp(28px,4vw,40px)] font-bold leading-tight">{tx('চা জয় কার্ড খুলুন', 'Open your ChaJoy card')}</h1>
        <p className="mt-2 text-base text-muted">{tx('কাগজের কার্ড হারানোর ঝামেলা নেই। স্ট্যাম্প জমান, রিওয়ার্ড নিন।', 'No more lost paper cards. Collect stamps, get rewards.')}</p>
      </div>
      <OtherRoleNotice here="customer" />
      <div className="flex flex-col gap-4">
        <GoogleOption label={tx('Google দিয়ে সাইন আপ', 'Sign up with Google')} next={next} />
        <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); void code.send(); }}>
          <PhoneField id="phone" value={code.phone} onChange={code.setPhone} hint={tx('এই নম্বরে একটি ৬ সংখ্যার OTP কোড পাঠানো হবে', 'We’ll send a 6-digit code to this number')} error={code.phoneError ? l(code.phoneError) : undefined} />
          <Button type="submit" size="lg" disabled={code.sending}>{code.sending ? tx('পাঠানো হচ্ছে…', 'Sending…') : tx('মোবাইল নম্বর দিয়ে সাইন আপ', 'Sign up with phone number')}</Button>
        </form>
        <LegalNote />
      </div>
      <p className="text-center text-[15px] text-muted">
        {tx('আগে থেকেই অ্যাকাউন্ট আছে?', 'Already have an account?')}{' '}
        <Link href={withQuery('/auth/login', { next })} className="font-bold text-ink underline underline-offset-4">{tx('লগইন করুন', 'Sign in')}</Link>
      </p>
    </AuthFrame>
  );
}

export default function SignUpPage() {
  return (
    <Suspense>
      <SignUpForm />
    </Suspense>
  );
}
