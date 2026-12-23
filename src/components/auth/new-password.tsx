'use client';

import { useState } from 'react';
import { PasswordField } from './fields';
import { isApiError } from '@/lib/api/client';
import { passwordProblemText } from '@/lib/api/messages';
import { passwordProblem, PASSWORD_MIN, type PasswordProblem } from '@/lib/domain/password';
import { useI18n, type Text } from '@/lib/i18n';

/** Choosing a new password, typed twice. `read` checks it with the server's own rules and hands it over, or shows what is wrong. */
export function useNewPassword() {
  const [first, setFirst] = useState('');
  const [again, setAgain] = useState('');
  const [problem, setProblem] = useState<{ field: 'first' | 'again'; text: Text } | null>(null);
  return {
    first,
    again,
    problem,
    set: (field: 'first' | 'again', value: string) => {
      (field === 'first' ? setFirst : setAgain)(value);
      setProblem(null);
    },
    read: (phone?: string | null): string | null => {
      const weak = passwordProblem(first, phone);
      if (weak) setProblem({ field: 'first', text: passwordProblemText(weak) });
      else if (first !== again) setProblem({ field: 'again', text: { bn: 'দুটি পাসওয়ার্ড মেলেনি।', en: 'The two passwords do not match.' } });
      else return first;
      return null;
    },
    /** Puts the server's refusal of the password under the box. False when the error is about something else. */
    fail: (e: unknown): boolean => {
      if (!isApiError(e) || e.code !== 'PASSWORD_WEAK') return false;
      setProblem({ field: 'first', text: passwordProblemText((e.details as { problem?: PasswordProblem } | undefined)?.problem ?? 'easy') });
      return true;
    },
  };
}

export type NewPassword = ReturnType<typeof useNewPassword>;

export function NewPasswordFields({ fresh, autoFocus }: { fresh: NewPassword; autoFocus?: boolean }) {
  const { tx, l, n } = useI18n();
  const error = (field: 'first' | 'again') => (fresh.problem?.field === field ? l(fresh.problem.text) : undefined);
  return (
    <>
      <PasswordField id="new-password" label={tx('নতুন পাসওয়ার্ড', 'New password')} value={fresh.first} onChange={(v) => fresh.set('first', v)} autoComplete="new-password" autoFocus={autoFocus} hint={tx(`কমপক্ষে ${n(PASSWORD_MIN)} অক্ষর`, `At least ${PASSWORD_MIN} characters`)} error={error('first')} />
      <PasswordField id="new-password-again" label={tx('পাসওয়ার্ড আবার লিখুন', 'Type the password again')} value={fresh.again} onChange={(v) => fresh.set('again', v)} autoComplete="new-password" error={error('again')} />
    </>
  );
}
