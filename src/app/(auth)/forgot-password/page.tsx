'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft } from 'lucide-react';
import { PhoneField } from '@/components/auth/fields';
import { AuthFrame } from '@/components/auth/frame';
import { NewPasswordFields, useNewPassword } from '@/components/auth/new-password';
import { PhoneCodeStep, usePhoneCode } from '@/components/auth/phone-code';
import { Button, ButtonLink } from '@/components/ui';
import { api, isApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { useSession } from '@/lib/api/session';
import { useI18n } from '@/lib/i18n';

/** A forgotten password (or one never set): a code to the number, and a new password beside it. Signs the customer in. */
export default function ForgotPasswordPage() {
  const { tx, l } = useI18n();
  const router = useRouter();
  const { refresh } = useSession();
  const code = usePhoneCode();
  const fresh = useNewPassword();
  const [busy, setBusy] = useState(false);
  const [noAccount, setNoAccount] = useState(false);

  const save = async () => {
    if (!code.challenge || busy) return;
    const typed = code.readCode();
    const newPassword = fresh.read(code.challenge.phone);
    if (!typed || !newPassword) return;
    setBusy(true);
    try {
      const { setupComplete } = await api.post<{ setupComplete: boolean }>('/api/auth/password/reset', { challengeId: code.challenge.challengeId, code: typed, newPassword });
      await refresh();
      router.replace(setupComplete ? '/cards' : '/setup');
    } catch (e) {
      if (!fresh.fail(e)) code.setCodeError(errorText(e));
      setNoAccount(isApiError(e) && e.code === 'ACCOUNT_NOT_FOUND');
      setBusy(false);
    }
  };

  return (
    <AuthFrame>
      {code.challenge ? (
        <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          <PhoneCodeStep code={code} title={tx('নতুন পাসওয়ার্ড দিন', 'Set a new password')} onBack={() => { code.restart(); setNoAccount(false); }}>
            {noAccount && <ButtonLink href="/signup" variant="secondary">{tx('সাইন আপ করুন', 'Sign up')}</ButtonLink>}
            <NewPasswordFields fresh={fresh} />
            <Button type="submit" size="lg" disabled={busy}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : tx('সেভ করে লগইন করুন', 'Save and sign in')}</Button>
          </PhoneCodeStep>
        </form>
      ) : (
        <form className="flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); void code.send(); }}>
          <Link href="/login" className="inline-flex min-h-10 items-center gap-1.5 self-start text-[15px] font-bold"><ArrowLeft size={18} aria-hidden="true" />{tx('লগইনে ফিরুন', 'Back to sign-in')}</Link>
          <div>
            <h1 className="font-display text-[clamp(28px,4vw,40px)] font-bold leading-tight">{tx('পাসওয়ার্ড ভুলে গেছেন?', 'Forgot your password?')}</h1>
            <p className="mt-2 text-base text-muted">{tx('মোবাইল নম্বর দিন। একটি কোড পাঠাব, সেটি দিয়ে নতুন পাসওয়ার্ড ঠিক করবেন। আগে কখনো পাসওয়ার্ড না দিয়ে থাকলেও এভাবেই দিন।', 'Enter your mobile number. We’ll send a code, and you set a new password with it. If you never had a password, set one here too.')}</p>
          </div>
          <PhoneField id="phone" value={code.phone} onChange={code.setPhone} error={code.phoneError ? l(code.phoneError) : undefined} />
          <Button type="submit" size="lg" disabled={code.sending}>{code.sending ? tx('পাঠানো হচ্ছে…', 'Sending…') : tx('কোড পাঠান', 'Send code')}</Button>
        </form>
      )}
    </AuthFrame>
  );
}
