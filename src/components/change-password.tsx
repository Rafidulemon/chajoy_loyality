'use client';

import { useId, useRef, useState, type FormEvent } from 'react';
import { KeyRound } from 'lucide-react';
import { PasswordField } from './auth/fields';
import { NewPasswordFields, useNewPassword } from './auth/new-password';
import { Button, Notice } from './ui';
import { api, isApiError } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { useI18n, type Text } from '@/lib/i18n';

type Whose = 'staff' | 'customer';
const ENDPOINT: Record<Whose, string> = { staff: '/api/staff/password', customer: '/api/me/password' };

/**
 * Changing one's own password, for customers and staff: the current one, then a new one twice. The server signs the person out
 * on every other device. `known` is the current password when the person has just typed it (signing in with a first password):
 * it is then not asked again. `onChanged` takes over after a change; without it the form says that it worked.
 */
export function ChangePasswordForm({ whose, phone, known, onChanged, onClose }: { whose: Whose; phone?: string | null; known?: string; onChanged?: () => void; onClose?: () => void }) {
  const { tx, l } = useI18n();
  const [current, setCurrent] = useState(known ?? '');
  const [currentError, setCurrentError] = useState<Text | null>(null);
  const [failure, setFailure] = useState<Text | null>(null);
  const fresh = useNewPassword();
  const [busy, setBusy] = useState(false);
  const [changed, setChanged] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setFailure(null);
    if (!current) return setCurrentError({ bn: 'বর্তমান পাসওয়ার্ড লিখুন', en: 'Enter your current password' });
    const next = fresh.read(phone);
    if (!next) return;
    if (next === current) return setFailure({ bn: 'নতুন পাসওয়ার্ড আগেরটি থেকে আলাদা হতে হবে।', en: 'The new password must be different from the current one.' });
    setBusy(true);
    try {
      await api.post(ENDPOINT[whose], { currentPassword: current, newPassword: next });
      if (onChanged) onChanged();
      else setChanged(true);
    } catch (err) {
      setBusy(false);
      if (fresh.fail(err)) return;
      // A wrong current password is refused with the sign-in message, which talks about the mobile number: say what is meant here.
      if (isApiError(err) && err.code === 'INVALID_CREDENTIALS' && !known) setCurrentError({ bn: 'বর্তমান পাসওয়ার্ড ঠিক নয়।', en: 'The current password is not right.' });
      else setFailure(errorText(err));
    }
  };

  if (changed) {
    return (
      <div className="flex flex-col items-start gap-3">
        <Notice>{tx('পাসওয়ার্ড বদলানো হয়েছে। আপনার অন্য ডিভাইসগুলো থেকে লগআউট হয়ে গেছে।', 'Your password was changed. You were signed out on your other devices.')}</Notice>
        {onClose && <Button size="sm" variant="secondary" onClick={onClose}>{tx('ঠিক আছে', 'Done')}</Button>}
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-col gap-3.5">
      {known === undefined && (
        <PasswordField id="current-password" label={tx('বর্তমান পাসওয়ার্ড', 'Current password')} value={current} onChange={(v) => { setCurrent(v); setCurrentError(null); setFailure(null); }} autoComplete="current-password" error={currentError ? l(currentError) : undefined} />
      )}
      <NewPasswordFields fresh={fresh} autoFocus={known !== undefined} />
      {failure && <Notice tone="danger">{l(failure)}</Notice>}
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" disabled={busy}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : tx('পাসওয়ার্ড সেভ করুন', 'Save password')}</Button>
        {onClose && <Button variant="secondary" onClick={onClose} disabled={busy}>{tx('বাতিল', 'Cancel')}</Button>}
      </div>
    </form>
  );
}

/**
 * A button that opens "Change password" in a dialog. `icon` is the compact round form for headers; `ghost` is the labelled one for menus.
 * The form is only mounted while the dialog is open, so it starts empty every time.
 */
export function ChangePasswordButton({ whose, phone, variant = 'ghost' }: { whose: Whose; phone?: string | null; variant?: 'ghost' | 'icon' }) {
  const { tx } = useI18n();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const label = tx('পাসওয়ার্ড বদলান', 'Change password');
  const show = () => {
    setOpen(true);
    dialog.current?.showModal();
  };

  return (
    <>
      {variant === 'icon' ? (
        <button type="button" onClick={show} aria-label={label} title={label} className="flex size-11 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-surface2">
          <KeyRound size={20} aria-hidden="true" />
        </button>
      ) : (
        <Button variant="ghost" size="sm" onClick={show}>
          <KeyRound size={18} aria-hidden="true" />
          {label}
        </Button>
      )}
      <dialog ref={dialog} onClose={() => setOpen(false)} aria-labelledby={titleId} className="m-auto w-[min(92vw,420px)] rounded-card border border-line bg-surface p-5 text-ink shadow-xl backdrop:bg-black/40">
        {open && (
          <div className="flex flex-col gap-4">
            <h2 id={titleId} className="font-display text-2xl font-bold">{label}</h2>
            <ChangePasswordForm whose={whose} phone={phone} onClose={() => dialog.current?.close()} />
          </div>
        )}
      </dialog>
    </>
  );
}
