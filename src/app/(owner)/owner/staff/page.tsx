'use client';

import { useEffect, useRef, useState } from 'react';
import { KeyRound, Lock, Pencil, Plus, X } from 'lucide-react';
import { PasswordField } from '@/components/auth/fields';
import { OwnerHeader } from '@/components/owner-header';
import { Badge, Button, Card, Field, Notice, Switch, inputClass, type Tone } from '@/components/ui';
import { ADMIN_KEYS, ALERT_CLASS, issueFields, useAdminStaff } from '@/lib/api/admin-config';
import { ROLE_TEXT, useCan } from '@/lib/api/admin-customers';
import { api, isApiError } from '@/lib/api/client';
import { useBranches } from '@/lib/api/branches';
import { errorText, passwordProblemText } from '@/lib/api/messages';
import { useSession } from '@/lib/api/session';
import type { StaffRowDto } from '@/lib/contracts/admin';
import type { StaffRoleDto } from '@/lib/contracts/dto';
import { passwordProblem, PASSWORD_MIN, type PasswordProblem } from '@/lib/domain/password';
import { manageableRoles, seesAllOutlets, type StaffRole } from '@/lib/domain/permissions';
import { formatPhone, normalizePhone } from '@/lib/domain/phone';
import { avatarColor, bnDigits, initialOf, relativeDays } from '@/lib/format';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const t = (bn: string, en: string): Text => ({ bn, en });

const TONE: Record<StaffRoleDto, Tone> = { super_admin: 'solidAqua', admin: 'brand', branch_owner: 'rose', manager: 'ok', cashier: 'warn' };

const toRole = (role: StaffRoleDto) => role.toUpperCase() as StaffRole;
const allOutlets = (role: StaffRoleDto) => seesAllOutlets(toRole(role));

/** What each role can do, as the server enforces it (src/lib/domain/permissions.ts). */
const ABOUT: { role: StaffRoleDto; can: Text; bg: string }[] = [
  { role: 'super_admin', bg: 'var(--brand-soft)', can: t('অ্যাডমিনের সবকিছু, সাথে অ্যাডমিন অ্যাকাউন্ট যোগ ও পরিচালনা', 'Everything an admin can do, plus adding and managing admin accounts') },
  { role: 'admin', bg: 'var(--brand-soft)', can: t('সব আউটলেট: লয়্যালটি প্রোগ্রাম, স্টাফ, আউটলেট, অফার, SMS, গ্রাহক ও এক্সপোর্ট', 'All outlets: the loyalty program, staff, outlets, offers, SMS, customers and exports') },
  { role: 'branch_owner', bg: 'var(--rose-soft)', can: t('শুধু নিজের আউটলেট: সেখানে যোগ হওয়া গ্রাহক, দেওয়া স্ট্যাম্প ও রিওয়ার্ড, এবং ক্যাশিয়ারদের অ্যাকাউন্ট', 'Their own outlets only: the customers registered there, the stamps and rewards given, and the cashier accounts') },
  { role: 'manager', bg: 'var(--aqua-soft)', can: t('কাউন্টারের সব কাজ, সাথে গ্রাহক দেখা, স্ট্যাম্প ঠিক করা, অফার, SMS এবং নিজের আউটলেটের ড্যাশবোর্ড', 'Counter work, plus customers, stamp adjustments, offers, SMS and the dashboard for their own outlets') },
  { role: 'cashier', bg: 'var(--tangerine-soft)', can: t('কাউন্টারের কাজ: QR স্ক্যান, স্ট্যাম্প ও রিওয়ার্ড দেওয়া, নতুন গ্রাহক যোগ। দিনের সীমার বেশি দিতে ম্যানেজারের পাসওয়ার্ড লাগে', 'Counter work: scan QR codes, give stamps and rewards, add new customers. Going over the daily limit needs a manager’s password') },
];

/** "Online now" within 5 minutes of the last request (the server records it about once a minute), then minutes, hours and days. */
function lastActive(iso: string | null, now: number): Text {
  if (!iso) return t('এখনো লগইন করেননি', 'Never signed in');
  const at = Date.parse(iso);
  const minutes = Math.max(0, Math.floor((now - at) / 60_000));
  if (minutes < 5) return t('এখন অনলাইন', 'Online now');
  if (minutes < 60) return t(`${bnDigits(String(minutes))} মিনিট আগে`, `${minutes} min ago`);
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return t(`${bnDigits(String(hours))} ঘণ্টা আগে`, `${hours} hour${hours === 1 ? '' : 's'} ago`);
  return relativeDays(at, now);
}

/** What the server refused, in this screen's words. */
function staffError(e: unknown): Text {
  if (!isApiError(e)) return errorText(e);
  if (e.code === 'PHONE_TAKEN') return t('এই নম্বরে আগে থেকেই একজন স্টাফ আছেন।', 'A staff member with this number already exists.');
  if (e.code === 'PASSWORD_WEAK') return passwordProblemText((e.details as { problem?: PasswordProblem } | undefined)?.problem ?? 'easy');
  if (issueFields(e).includes('email')) return t('ইমেইল ঠিকানাটি ঠিক নয়', 'That email address is not valid');
  return errorText(e);
}

type Outlet = { id: string; name: Text; main?: boolean };

/** Adds an account, or edits one (`staff`). Only the roles and outlets this person may give are offered. */
function StaffForm({ staff, roles, outlets, outletsLoading, onSaved, onClose }: { staff?: StaffRowDto; roles: StaffRoleDto[]; outlets: Outlet[]; outletsLoading: boolean; onSaved: (saved: StaffRowDto) => void; onClose: () => void }) {
  const { tx, l, n } = useI18n();
  const card = useRef<HTMLDivElement>(null);
  const [name, setName] = useState(staff?.name ?? '');
  const [email, setEmail] = useState(staff?.email ?? '');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<StaffRoleDto>(staff?.role ?? 'cashier');
  /** The outlets ticked so far. Null until one is picked, so the main (or only) outlet is the starting choice once the outlets have loaded. */
  const [picked, setPicked] = useState<string[] | null>(staff && !allOutlets(staff.role) ? staff.branches.map((b) => b.id) : null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<Text | null>(null);

  // The form opens at the top while "Edit" is pressed further down the page.
  useEffect(() => {
    card.current?.scrollIntoView({ block: 'nearest' });
  }, []);

  const startId = (outlets.find((b) => b.main) ?? outlets[0])?.id;
  const chosen = picked ?? (startId ? [startId] : []);
  const selected = allOutlets(role) ? [] : role === 'cashier' ? chosen.slice(0, 1) : chosen;
  const change = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setError(null);
  };

  const save = async () => {
    if (saving) return;
    const e164 = normalizePhone(phone);
    if (name.trim().length < 2) return setError(t('নাম লিখুন (অন্তত ২ অক্ষর)', 'Enter a name (at least 2 characters)'));
    if (!staff && !e164) return setError(t('সঠিক মোবাইল নম্বর দিন', 'Enter a valid Bangladeshi mobile number'));
    if (!allOutlets(role) && !selected.length) return setError(t('অন্তত একটি আউটলেট বেছে নিন', 'Pick at least one outlet'));
    const weak = staff ? null : passwordProblem(password, e164);
    if (weak) return setError(passwordProblemText(weak));
    setSaving(true);
    setError(null);
    try {
      const details = { name: name.trim(), email: email.trim() };
      if (staff) {
        // Role and outlets are only sent when they changed: changing them signs the person out.
        const before = staff.branches.map((b) => b.id).sort().join();
        const moved = role !== staff.role || [...selected].sort().join() !== before;
        onSaved(await api.patch<StaffRowDto>(ADMIN_KEYS.staffOne(staff.id), { ...details, ...(moved ? { role, branchIds: selected } : {}) }));
      } else onSaved(await api.post<StaffRowDto>(ADMIN_KEYS.staff, { ...details, phone: e164, role, branchIds: selected, password }));
    } catch (e) {
      setError(staffError(e));
      setSaving(false);
    }
  };

  return (
    <div ref={card} className="scroll-mt-4">
      <Card className="flex flex-col gap-4 border-2 border-brand">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-bold">{staff ? tx(`${staff.name}-এর তথ্য`, `Edit ${staff.name}`) : roles.length > 1 ? tx('নতুন স্টাফ', 'New staff member') : tx('নতুন ক্যাশিয়ার', 'New cashier')}</h2>
          <button type="button" onClick={onClose} disabled={saving} aria-label={tx('বাতিল', 'Cancel')} className="flex size-11 items-center justify-center rounded-full bg-surface2 disabled:opacity-60"><X size={20} aria-hidden="true" /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-4" autoComplete="off">
          <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
            <div className="grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-4">
              <Field id="sn" label={tx('নাম', 'Name')}><input id="sn" autoComplete="off" maxLength={80} value={name} onChange={(e) => change(setName)(e.target.value)} placeholder={tx('রাকিব', 'Rakib')} className={inputClass} /></Field>
              {!staff && <Field id="sp" label={tx('মোবাইল নম্বর', 'Mobile number')}><input id="sp" type="tel" inputMode="numeric" autoComplete="off" value={phone} onChange={(e) => change(setPhone)(e.target.value)} placeholder="01XXX-XXXXXX" className={inputClass} /></Field>}
              <Field id="se" label={<>{tx('ইমেইল', 'Email')} <span className="font-medium text-muted">{tx('(ঐচ্ছিক)', '(optional)')}</span></>}><input id="se" type="email" autoComplete="off" maxLength={120} value={email} onChange={(e) => change(setEmail)(e.target.value)} placeholder="name@example.com" className={inputClass} /></Field>
              {roles.length > 1 && (
                <Field id="sr" label={tx('ভূমিকা', 'Role')}>
                  <select id="sr" value={role} onChange={(e) => change(setRole)(e.target.value as StaffRoleDto)} className={inputClass}>
                    {roles.map((r) => <option key={r} value={r}>{l(ROLE_TEXT[r])}</option>)}
                  </select>
                </Field>
              )}
              {role === 'cashier' && (
                <Field id="sb" label={tx('আউটলেট', 'Outlet')} hint={outlets.length > 1 ? tx('ক্যাশিয়ার একটি আউটলেটেই কাজ করেন', 'A cashier works at one outlet') : undefined}>
                  <select id="sb" value={selected[0] ?? ''} onChange={(e) => change(setPicked)([e.target.value])} className={inputClass}>
                    {outlets.length === 0 && <option value="">{outletsLoading ? tx('লোড হচ্ছে…', 'Loading…') : tx('কোনো আউটলেট নেই', 'No outlets')}</option>}
                    {outlets.map((b) => <option key={b.id} value={b.id}>{l(b.name)}</option>)}
                  </select>
                </Field>
              )}
            </div>
            {(role === 'manager' || role === 'branch_owner') && (
              <fieldset className="min-w-0">
                <legend className="mb-1 text-sm font-bold">{tx('আউটলেট', 'Outlets')}</legend>
                <p className="mb-2 text-sm text-muted">{role === 'manager' ? tx('ম্যানেজার এক বা একাধিক আউটলেটে কাজ করতে পারেন', 'A manager can work at one or more outlets') : tx('ব্রাঞ্চ ওনার শুধু এই আউটলেটগুলোর তথ্য দেখবেন', 'A branch owner sees only these outlets')}</p>
                {outlets.length === 0 ? (
                  <p className="text-sm text-muted">{outletsLoading ? tx('লোড হচ্ছে…', 'Loading…') : tx('কোনো আউটলেট নেই', 'No outlets')}</p>
                ) : (
                  <div className="grid max-h-[320px] grid-cols-[repeat(auto-fill,minmax(200px,1fr))] gap-2 overflow-y-auto">
                    {outlets.map((b) => (
                      <label key={b.id} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border-[1.5px] border-line2 bg-surface px-3 font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand-soft">
                        <input type="checkbox" checked={selected.includes(b.id)} onChange={() => change(setPicked)(selected.includes(b.id) ? selected.filter((x) => x !== b.id) : [...selected, b.id])} className="size-5 shrink-0 accent-brand" />
                        <span className="min-w-0 break-words">{l(b.name)}</span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
            )}
            {!staff && (
              <PasswordField id="first-password" label={tx('প্রথমবার লগইনের পাসওয়ার্ড', 'First-time login password')} value={password} onChange={change(setPassword)} autoComplete="new-password" hint={tx(`কমপক্ষে ${n(PASSWORD_MIN)} অক্ষর। এটি তাঁকে দিন: প্রথমবার লগইন করেই তিনি নিজের পাসওয়ার্ড ঠিক করবেন।`, `At least ${PASSWORD_MIN} characters. Give it to them: they set their own password the first time they sign in.`)} />
            )}
          </fieldset>
          {error && <p role="alert" className="text-sm font-semibold text-danger">{l(error)}</p>}
          <div className="flex flex-wrap justify-end gap-2.5">
            <Button type="button" variant="secondary" onClick={onClose} disabled={saving}>{tx('বাতিল', 'Cancel')}</Button>
            <Button type="submit" disabled={saving}>{saving ? tx('সেভ হচ্ছে…', 'Saving…') : staff ? tx('সেভ করুন', 'Save') : tx('যোগ করুন', 'Add')}</Button>
          </div>
        </form>
      </Card>
    </div>
  );
}

/** The panel on a staff card for a forgotten password: a new first password to hand over. */
function ResetPassword({ staff, onDone, onCancel }: { staff: StaffRowDto; onDone: (saved: StaffRowDto) => void; onCancel: () => void }) {
  const { tx, l } = useI18n();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (busy) return;
    const weak = passwordProblem(password, staff.phone);
    if (weak) return setError(passwordProblemText(weak));
    setBusy(true);
    try {
      onDone(await api.post<StaffRowDto>(ADMIN_KEYS.staffResetPassword(staff.id), { password }));
    } catch (e) {
      setError(staffError(e));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="flex flex-col gap-2.5 rounded-2xl bg-surface2 p-3.5">
      <PasswordField id={`reset-${staff.id}`} label={tx('নতুন প্রথমবারের পাসওয়ার্ড', 'New first-time password')} value={password} onChange={(v) => { setPassword(v); setError(null); }} autoComplete="new-password" autoFocus hint={tx('তিনি সব ডিভাইস থেকে লগআউট হবেন এবং এটি দিয়ে ঢুকে নিজের পাসওয়ার্ড ঠিক করবেন।', 'They are signed out on every device, sign in with this and set their own.')} error={error ? l(error) : undefined} />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : tx('রিসেট করুন', 'Reset')}</Button>
        <Button variant="ghost" size="sm" disabled={busy} onClick={onCancel}>{tx('বাতিল', 'Cancel')}</Button>
      </div>
    </form>
  );
}

/**
 * Staff accounts (MG-17). An admin sees everyone; a branch owner sees and manages the cashiers of their own outlets. Accounts a
 * person may not change (their own, and anyone at their level or above) show without buttons; the server refuses them anyway.
 */
export default function StaffPage() {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const { staff: me, loading: sessionLoading } = useSession();
  // Nothing is requested until the role is known to have a Staff screen.
  const allowed = can('staff.manage');
  const { data, error, isLoading, mutate } = useAdminStaff(allowed);
  const { branches, loading: outletsLoading } = useBranches();

  const roles = me ? manageableRoles(toRole(me.role)).map((r) => r.toLowerCase() as StaffRoleDto) : [];
  const onlyCashiers = roles.length === 1;
  const outlets = me && !allOutlets(me.role) ? branches.filter((b) => me.allowedBranchIds.includes(b.id)) : branches;

  /** The open form: a new account, or one being edited. */
  const [form, setForm] = useState<'add' | StaffRowDto | null>(null);
  // The dashboard's "Add staff" shortcut links here with ?add=1.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add')) setForm('add');
  }, []);
  const [notice, setNotice] = useState<Text | null>(null);
  const [listError, setListError] = useState<Text | null>(null);
  const [open, setOpen] = useState<{ id: string; kind: 'off' | 'reset' } | null>(null);
  /** The person whose request is running. */
  const [busy, setBusy] = useState<string | null>(null);

  const edit = (next: 'add' | StaffRowDto | null) => {
    setForm(next);
    setNotice(null);
    setListError(null);
  };
  const replace = (saved: StaffRowDto) => void mutate((current) => (current ?? []).map((x) => (x.id === saved.id ? saved : x)), { revalidate: true });

  /** Switch an account on or off. Off signs the person out at once, so it is confirmed first. */
  const setActive = async (s: StaffRowDto, active: boolean) => {
    setBusy(s.id);
    setListError(null);
    setOpen(null);
    try {
      await mutate(async (current) => {
        const updated = await api.patch<StaffRowDto>(ADMIN_KEYS.staffOne(s.id), { active });
        return (current ?? []).map((x) => (x.id === s.id ? updated : x));
      }, { optimisticData: (current) => (current ?? []).map((x) => (x.id === s.id ? { ...x, active } : x)), rollbackOnError: true, revalidate: true });
    } catch (e) {
      setListError(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const now = Date.now();
  const addLabel = onlyCashiers ? tx('ক্যাশিয়ার যোগ করুন', 'Add cashier') : tx('স্টাফ যোগ করুন', 'Add staff');

  return (
    <>
      <OwnerHeader
        title={onlyCashiers ? tx('ক্যাশিয়ার', 'Cashiers') : tx('স্টাফ', 'Staff')}
        subtitle={onlyCashiers ? tx('আপনার আউটলেটের ক্যাশিয়ারদের অ্যাকাউন্ট', 'The cashier accounts of your outlets') : tx('কে কোন আউটলেটে স্ট্যাম্প ও রিওয়ার্ড দিতে পারবে', 'Who can give stamps and rewards, and where')}
        actions={allowed ? <Button size="sm" onClick={() => edit('add')}><Plus size={18} strokeWidth={2.4} aria-hidden="true" />{addLabel}</Button> : undefined}
      />
      {notice && <Notice>{l(notice)}</Notice>}
      {listError && <p role="alert" className={ALERT_CLASS}>{l(listError)}</p>}
      {form && allowed && (
        <StaffForm
          key={form === 'add' ? 'add' : form.id}
          staff={form === 'add' ? undefined : form}
          roles={roles}
          outlets={outlets}
          outletsLoading={outletsLoading}
          onClose={() => edit(null)}
          onSaved={(saved) => {
            const added = form === 'add';
            edit(null);
            if (added) void mutate();
            else replace(saved);
            setNotice(added ? t(`${saved.name} যোগ হয়েছেন। তাঁকে মোবাইল নম্বর ও প্রথমবারের পাসওয়ার্ড দিয়ে লগইন করতে বলুন।`, `${saved.name} was added. Ask them to sign in with their mobile number and the first-time password.`) : t(`${saved.name}-এর তথ্য সেভ হয়েছে।`, `${saved.name}’s details were saved.`));
          }}
        />
      )}

      {sessionLoading || (allowed && isLoading) ? (
        <Card role="status" className="p-8 text-center text-muted">{tx('লোড হচ্ছে…', 'Loading…')}</Card>
      ) : !allowed ? (
        <Card className="flex flex-col items-center gap-2 p-8 text-center">
          <Lock size={24} className="text-muted" aria-hidden="true" />
          <p className="font-bold">{tx('আপনি স্টাফ পরিচালনা করতে পারেন না', 'You cannot manage staff')}</p>
        </Card>
      ) : error && !data ? (
        <Card className="flex flex-col items-center gap-3 p-8 text-center">
          <p role="alert" className="font-bold text-danger">{l(errorText(error))}</p>
          <Button variant="secondary" size="sm" onClick={() => void mutate()}>{tx('আবার চেষ্টা করুন', 'Try again')}</Button>
        </Card>
      ) : data?.length === 0 ? (
        <Card className="p-8 text-center text-muted">{tx('এখনো কোনো ক্যাশিয়ার নেই। উপরের বোতাম দিয়ে যোগ করুন।', 'No cashiers yet. Add one with the button above.')}</Card>
      ) : (
        <div className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-4">
          {(data ?? []).map((s) => {
            const mine = s.id !== me?.id && roles.includes(s.role);
            return (
              <article key={s.id} className={cn('flex flex-col gap-3.5 rounded-card border border-line bg-surface p-5', !s.active && 'opacity-60')}>
                <div className="flex items-center gap-3">
                  <span className="flex size-[50px] shrink-0 items-center justify-center rounded-[17px] font-display text-xl font-extrabold text-navy" style={{ background: avatarColor(s.id) }}>{l(initialOf(s.name))}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-[17px] font-bold">{s.name}</span>
                    <Badge tone={TONE[s.role]} className="mt-0.5">{l(ROLE_TEXT[s.role])}</Badge>
                  </span>
                  {mine && (
                    <fieldset disabled={busy === s.id} className="m-0 shrink-0 border-0 p-0 [&_button:disabled]:opacity-60">
                      <Switch checked={s.active} onChange={(on) => (on ? void setActive(s, true) : setOpen({ id: s.id, kind: 'off' }))} label={tx(`${s.name} সক্রিয়`, `${s.name} active`)} />
                    </fieldset>
                  )}
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1.5 text-sm">
                  <dt className="text-muted">{tx('মোবাইল', 'Mobile')}</dt><dd className="text-right font-semibold">{formatPhone(s.phone)}</dd>
                  {s.email && <><dt className="text-muted">{tx('ইমেইল', 'Email')}</dt><dd className="break-all text-right font-semibold">{s.email}</dd></>}
                  <dt className="text-muted">{tx('আউটলেট', 'Outlet')}</dt><dd className="break-words text-right font-semibold">{allOutlets(s.role) ? tx('সব আউটলেট', 'All outlets') : s.branches.map((b) => l(b.name)).join(', ') || '—'}</dd>
                  <dt className="text-muted">{tx('আজ দেওয়া স্ট্যাম্প', 'Stamps today')}</dt><dd className="text-right font-semibold">{s.stampsToday === null ? '—' : n(s.stampsToday)}</dd>
                  <dt className="text-muted">{tx('শেষ সক্রিয়', 'Last active')}</dt><dd className="text-right font-semibold">{l(lastActive(s.lastSeenAt, now))}</dd>
                </dl>
                {s.mustChangePassword && <Badge tone="info" wrap className="self-start">{tx('নিজের পাসওয়ার্ড এখনো ঠিক করেননি', 'Has not set their own password yet')}</Badge>}
                {open?.id === s.id && open.kind === 'off' && (
                  <div className="flex flex-col gap-2.5 rounded-2xl bg-danger-soft p-3.5">
                    <p role="alert" className="text-sm font-bold text-danger">{tx(`${s.name}-কে বন্ধ করবেন? তিনি সঙ্গে সঙ্গে লগআউট হয়ে যাবেন।`, `Switch off ${s.name}? They are signed out at once.`)}</p>
                    <div className="flex flex-wrap gap-2">
                      <Button variant="danger" size="sm" disabled={busy === s.id} onClick={() => void setActive(s, false)}>{tx('হ্যাঁ, বন্ধ করুন', 'Yes, switch off')}</Button>
                      <Button variant="ghost" size="sm" disabled={busy === s.id} onClick={() => setOpen(null)}>{tx('না', 'No')}</Button>
                    </div>
                  </div>
                )}
                {open?.id === s.id && open.kind === 'reset' && (
                  <ResetPassword
                    staff={s}
                    onCancel={() => setOpen(null)}
                    onDone={(saved) => {
                      setOpen(null);
                      replace(saved);
                      setNotice(t(`${saved.name}-এর পাসওয়ার্ড রিসেট হয়েছে। নতুন পাসওয়ার্ডটি তাঁকে দিন।`, `${saved.name}’s password was reset. Give them the new one.`));
                    }}
                  />
                )}
                {mine && (
                  <div className="mt-auto flex flex-wrap gap-2">
                    <Button variant="secondary" size="sm" disabled={busy === s.id} onClick={() => edit(s)}><Pencil size={16} aria-hidden="true" />{tx('এডিট', 'Edit')}</Button>
                    <Button variant="secondary" size="sm" disabled={busy === s.id} onClick={() => { setNotice(null); setOpen({ id: s.id, kind: 'reset' }); }}><KeyRound size={16} aria-hidden="true" />{tx('পাসওয়ার্ড রিসেট', 'Reset password')}</Button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
      {!onlyCashiers && (
        <Card>
          <h2 className="text-lg font-bold">{tx('কে কী করতে পারবে', 'What each role can do')}</h2>
          <div className="mt-3.5 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-3">
            {ABOUT.map((r) => (
              <div key={r.role} className="rounded-[18px] p-4" style={{ background: r.bg }}>
                <p className="font-extrabold">{l(ROLE_TEXT[r.role])}</p>
                <p className="mt-1 text-sm leading-relaxed text-muted">{l(r.can)}</p>
              </div>
            ))}
          </div>
        </Card>
      )}
    </>
  );
}
