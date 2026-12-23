'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { OtpInput } from '@/components/otp-input';
import { useDemo } from '@/components/providers';
import { Notice } from '@/components/ui';
import { api } from '@/lib/api/client';
import { errorText, retryAfter } from '@/lib/api/messages';
import { formatPhone, normalizePhone } from '@/lib/domain/phone';
import { bnDigits } from '@/lib/format';
import { useI18n, type Text } from '@/lib/i18n';

const EMPTY = ['', '', '', '', '', ''];
type Challenge = { challengeId: string; phone: string; resendAt: number; mode: 'sms' | 'fixed' };

/**
 * Proving a phone number, for signing up, finishing a Google sign-up and setting a new password: the number typed so far, the
 * code that was sent to it, the six boxes and the "send again" countdown. The screen decides what confirming the code does.
 */
export function usePhoneCode() {
  const [phone, setPhoneText] = useState('');
  const [phoneError, setPhoneError] = useState<Text | null>(null);
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [digits, setDigits] = useState(EMPTY);
  const [codeError, setCodeError] = useState<Text | null>(null);
  const [sending, setSending] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!challenge) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [challenge]);

  /** Sends a code to the number. True when it is on its way; otherwise `phoneError` (or `codeError`, when sending again) says why. */
  const send = async (): Promise<boolean> => {
    const e164 = normalizePhone(phone);
    if (!e164) {
      setPhoneError({ bn: 'সঠিক মোবাইল নম্বর দিন, যেমন 1712-345678', en: 'Enter a valid mobile number, like 1712-345678' });
      return false;
    }
    setSending(true);
    setPhoneError(null);
    setCodeError(null);
    try {
      const r = await api.post<{ challengeId: string; resendAfterSec: number; mode: 'sms' | 'fixed' }>('/api/auth/otp/request', { phone: e164 });
      setNow(Date.now());
      setChallenge({ challengeId: r.challengeId, phone: e164, resendAt: Date.now() + r.resendAfterSec * 1000, mode: r.mode });
      setDigits(EMPTY);
      return true;
    } catch (e) {
      const wait = retryAfter(e);
      const text = errorText(e);
      const said = wait ? { bn: `${text.bn} (${bnDigits(String(wait))} সেকেন্ড)`, en: `${text.en} (${wait}s)` } : text;
      if (challenge) setCodeError(said);
      else setPhoneError(said);
      return false;
    } finally {
      setSending(false);
    }
  };

  return {
    phone,
    setPhone: (value: string) => {
      setPhoneText(value);
      setPhoneError(null);
    },
    phoneError,
    setPhoneError,
    challenge,
    digits,
    setDigits: (value: string[]) => {
      setDigits(value);
      setCodeError(null);
    },
    /** The six digits, or null (with a message under the boxes) while some are missing. */
    readCode: (): string | null => {
      if (digits.every(Boolean)) return digits.join('');
      setCodeError({ bn: '৬ সংখ্যার কোডটি পুরো লিখুন', en: 'Enter all 6 digits of the code' });
      return null;
    },
    codeError,
    setCodeError,
    sending,
    send,
    waitSeconds: challenge ? Math.max(0, Math.ceil((challenge.resendAt - now) / 1000)) : 0,
    /** Back to typing the number. */
    restart: () => {
      setChallenge(null);
      setCodeError(null);
    },
  };
}

export type PhoneCode = ReturnType<typeof usePhoneCode>;

/**
 * The "Enter the code" step: where it was sent, the six boxes and sending it again. `onComplete` runs when the sixth digit is
 * typed, for screens with nothing else to fill in.
 */
export function PhoneCodeStep({ code, title, onBack, onComplete, children }: { code: PhoneCode; title?: string; onBack: () => void; onComplete?: (code: string) => void; children: ReactNode }) {
  const { tx, l, n } = useI18n();
  const demo = useDemo();
  const { challenge, waitSeconds } = code;
  if (!challenge) return null;
  const number = formatPhone(challenge.phone);
  return (
    <>
      <button type="button" onClick={onBack} aria-label={tx('পেছনে যান', 'Go back')} className="flex size-11 items-center justify-center rounded-full border border-line bg-surface">
        <ArrowLeft size={20} aria-hidden="true" />
      </button>
      <div>
        <h1 className="font-display text-[clamp(28px,4vw,40px)] font-bold leading-tight">{title ?? tx('কোডটি লিখুন', 'Enter the code')}</h1>
        <p className="mt-2 text-muted">{tx(`${bnDigits(number)} নম্বরে পাঠানো ৬ সংখ্যার কোড`, `Sent to ${number}`)}</p>
      </div>
      {challenge.mode === 'fixed' && (
        <Notice tone="warn">
          {demo
            ? tx('ডেমো: কোনো SMS যায়নি। আপনাকে দেওয়া ডেমো কোডটি লিখুন।', 'Demo: no SMS was sent. Enter the demo code you were given.')
            : tx('ডেভেলপমেন্ট মোড: কোনো SMS যায়নি। .env.local ফাইলের DEV_OTP_CODE কোডটি লিখুন।', 'Development mode: no SMS was sent. Enter the DEV_OTP_CODE from your .env.local file.')}
        </Notice>
      )}
      <OtpInput
        value={code.digits}
        onChange={(next) => {
          code.setDigits(next);
          if (next.every(Boolean)) onComplete?.(next.join(''));
        }}
        error={code.codeError ? l(code.codeError) : undefined}
      />
      <p className="text-[15px] text-muted">
        {waitSeconds > 0 ? (
          tx(`কোড পাননি? ০:${n(String(waitSeconds).padStart(2, '0'))} পরে আবার পাঠাতে পারবেন`, `Didn’t get it? Resend in 0:${String(waitSeconds).padStart(2, '0')}`)
        ) : (
          <button type="button" onClick={() => void code.send()} disabled={code.sending} className="font-bold text-ink underline underline-offset-4">{tx('আবার কোড পাঠান', 'Send the code again')}</button>
        )}
      </p>
      {children}
    </>
  );
}
