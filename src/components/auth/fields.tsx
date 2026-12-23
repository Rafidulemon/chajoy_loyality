'use client';

import { useState, type ReactNode } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { useGoogleButton } from '@/components/providers';
import { Field, inputClass } from '@/components/ui';
import { withQuery } from '@/lib/api/client';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';

/** The big mobile number box of the sign-in screens, with +880 in front. */
export function PhoneField({ id, value, onChange, hint, error, autoComplete = 'tel-national' }: { id: string; value: string; onChange: (value: string) => void; hint?: ReactNode; error?: string; autoComplete?: string }) {
  const { tx } = useI18n();
  return (
    <Field id={id} label={tx('মোবাইল নম্বর', 'Mobile number')} hint={hint} error={error}>
      <div className="flex h-14 overflow-hidden rounded-2xl border-[1.5px] border-line2 bg-surface focus-within:border-brand">
        <span className="flex items-center border-r border-line bg-surface2 px-3.5 text-[17px] font-bold">+880</span>
        <input id={id} type="tel" inputMode="numeric" autoComplete={autoComplete} placeholder="1712-345678" value={value} onChange={(e) => onChange(e.target.value)} className="min-w-0 flex-1 bg-transparent px-3.5 text-lg outline-none" />
      </div>
    </Field>
  );
}

/**
 * A password box with a button to show what was typed. `autoComplete` tells the browser's password manager what it is:
 * "current-password", "new-password", or "off" for somebody else's.
 */
export function PasswordField({ id, label, value, onChange, hint, error, autoComplete, autoFocus }: { id: string; label: ReactNode; value: string; onChange: (value: string) => void; hint?: ReactNode; error?: string; autoComplete: string; autoFocus?: boolean }) {
  const { tx } = useI18n();
  const [shown, setShown] = useState(false);
  return (
    <Field id={id} label={label} hint={hint} error={error}>
      <div className="relative">
        <input id={id} type={shown ? 'text' : 'password'} autoComplete={autoComplete} autoCapitalize="none" spellCheck={false} autoFocus={autoFocus} maxLength={200} value={value} onChange={(e) => onChange(e.target.value)} className={cn(inputClass, 'h-14 rounded-2xl pr-14 text-lg')} />
        <button type="button" onClick={() => setShown((v) => !v)} aria-pressed={shown} aria-label={shown ? tx('পাসওয়ার্ড লুকান', 'Hide password') : tx('পাসওয়ার্ড দেখুন', 'Show password')} className="absolute right-1.5 top-1.5 flex size-11 items-center justify-center rounded-xl text-muted hover:text-ink">
          {shown ? <EyeOff size={20} aria-hidden="true" /> : <Eye size={20} aria-hidden="true" />}
        </button>
      </div>
    </Field>
  );
}

/** Google's own "G". Its colours are Google's and stay the same in dark mode, as their branding rules ask. */
const GoogleMark = () => (
  <svg viewBox="0 0 48 48" className="size-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

/**
 * "Continue with Google", and the "or" line between it and the phone number form. Nothing at all when Google sign-in is off;
 * in development without the Google keys the button shows, switched off, with what is missing.
 */
export function GoogleOption({ label, next }: { label: string; next?: string | null }) {
  const { tx } = useI18n();
  const state = useGoogleButton();
  if (state === 'off') return null;
  const look = 'flex min-h-14 w-full items-center justify-center gap-3 rounded-2xl border-[1.5px] border-line2 bg-surface px-6 text-lg font-bold text-ink';
  return (
    <div className="flex flex-col gap-4">
      {state === 'on' ? (
        // A real link, not a fetch: the browser leaves for Google and comes back signed in.
        <a href={withQuery('/api/auth/google/start', { next })} className={cn(look, 'hover:bg-surface2')}>
          <GoogleMark />
          {label}
        </a>
      ) : (
        <div className="flex flex-col gap-1.5">
          <button type="button" disabled className={cn(look, 'cursor-not-allowed opacity-60')}>
            <GoogleMark />
            {label}
          </button>
          <p className="text-[13px] font-semibold text-warn">{tx('ডেভেলপমেন্ট: চালু করতে .env.local ফাইলে GOOGLE_CLIENT_ID ও GOOGLE_CLIENT_SECRET দিন।', 'Development: add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env.local to switch this on.')}</p>
        </div>
      )}
      <div className="flex items-center gap-3 text-sm font-semibold text-muted">
        <span className="h-px flex-1 bg-line2" />
        {tx('অথবা', 'or')}
        <span className="h-px flex-1 bg-line2" />
      </div>
    </div>
  );
}
