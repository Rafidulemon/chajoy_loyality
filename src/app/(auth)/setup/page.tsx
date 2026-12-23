'use client';

import { useEffect, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Cake, Lock, TriangleAlert } from 'lucide-react';
import { PhoneField } from '@/components/auth/fields';
import { NewPasswordFields, useNewPassword } from '@/components/auth/new-password';
import { PhoneCodeStep, usePhoneCode } from '@/components/auth/phone-code';
import { PenguinLoader } from '@/components/penguin-loader';
import { Button, Field, Notice, Switch, inputClass } from '@/components/ui';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { SESSION_KEY, useSession } from '@/lib/api/session';
import type { MeDto, SessionDto } from '@/lib/contracts/dto';
import { formatPhone } from '@/lib/domain/phone';
import { dhakaDayKey } from '@/lib/domain/time';
import { bnDigits } from '@/lib/format';
import { useI18n, type Text } from '@/lib/i18n';
import { mutate } from 'swr';

const MONTHS = [
  ['জানুয়ারি', 'January'], ['ফেব্রুয়ারি', 'February'], ['মার্চ', 'March'], ['এপ্রিল', 'April'], ['মে', 'May'], ['জুন', 'June'],
  ['জুলাই', 'July'], ['আগস্ট', 'August'], ['সেপ্টেম্বর', 'September'], ['অক্টোবর', 'October'], ['নভেম্বর', 'November'], ['ডিসেম্বর', 'December'],
] as const;
const daysIn = (month: number, year: number) => new Date(Date.UTC(year || 2000, month, 0)).getUTCDate();

/** "17 April 1998" for a saved "1998-04-17". */
function fullBirthday(value: string): Text {
  const [y, m, d] = value.split('-').map(Number);
  const [bn, en] = MONTHS[m - 1];
  return { bn: bnDigits(`${d} ${bn} ${y}`), en: `${d} ${en} ${y}` };
}

/**
 * Day, month and year as three lists, so the order is always clear. The browser's own date field shows MM/DD/YYYY on many
 * phones, which reads wrongly in Bangladesh. `value` is YYYY-MM-DD, or '' until all three are chosen.
 */
function BirthdayPicker({ id, value, onChange }: { id: string; value: string; onChange: (value: string) => void }) {
  const { tx, n, lang } = useI18n();
  const split = (v: string) => {
    const [y = '', m = '', d = ''] = v ? v.split('-') : [];
    return { y, m: m ? String(Number(m)) : '', d: d ? String(Number(d)) : '' };
  };
  const [parts, setParts] = useState(() => split(value));

  const set = (key: 'd' | 'm' | 'y', v: string) => {
    const next = { ...parts, [key]: v };
    const max = next.m ? daysIn(Number(next.m), Number(next.y)) : 31;
    if (next.d && Number(next.d) > max) next.d = String(max);
    setParts(next);
    onChange(next.y && next.m && next.d ? `${next.y}-${next.m.padStart(2, '0')}-${next.d.padStart(2, '0')}` : '');
  };

  const thisYear = new Date().getFullYear();
  const max = parts.m ? daysIn(Number(parts.m), Number(parts.y)) : 31;
  const select = inputClass;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.1fr)] gap-2">
      <select id={id} aria-label={tx('দিন', 'Day')} value={parts.d} onChange={(e) => set('d', e.target.value)} className={select}>
        <option value="">{tx('দিন', 'Day')}</option>
        {Array.from({ length: max }, (_, i) => <option key={i} value={String(i + 1)}>{n(i + 1)}</option>)}
      </select>
      <select aria-label={tx('মাস', 'Month')} value={parts.m} onChange={(e) => set('m', e.target.value)} className={select}>
        <option value="">{tx('মাস', 'Month')}</option>
        {MONTHS.map(([bn, en], i) => <option key={en} value={String(i + 1)}>{lang === 'bn' ? bn : en}</option>)}
      </select>
      <select aria-label={tx('বছর', 'Year')} value={parts.y} onChange={(e) => set('y', e.target.value)} className={select}>
        <option value="">{tx('বছর', 'Year')}</option>
        {Array.from({ length: 100 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{n(String(y))}</option>)}
      </select>
    </div>
  );
}

/** What the account already has, as one row that cannot be edited: a confirmed number, a saved date of birth. */
function Locked({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex items-center gap-3 rounded-[18px] border border-line bg-surface2 px-4 py-3">
      <Lock size={18} className="shrink-0 text-muted" aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{label}</p>
        <p className="font-semibold">{value}</p>
        <p className="text-[13px] text-muted">{note}</p>
      </div>
    </div>
  );
}

function Hero({ title, text }: { title: string; text: string }) {
  return (
    <div className="relative overflow-hidden rounded-[26px] bg-tangerine p-6 text-navy">
      <span aria-hidden="true" className="absolute -right-8 -top-8 size-[120px] rounded-full bg-rose" />
      <span aria-hidden="true" className="absolute -bottom-10 right-[70px] size-20 rounded-full bg-[#97C334]" />
      <h1 className="relative max-w-[70%] font-display text-[32px] font-extrabold leading-tight">{title}</h1>
      <p className="relative mt-1.5 max-w-[70%] font-medium">{text}</p>
    </div>
  );
}

function Form({ onSubmit, children }: { onSubmit: () => void; children: ReactNode }) {
  return (
    <form className="mx-auto flex w-full max-w-[560px] flex-col gap-5" onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>
      {children}
    </form>
  );
}

function Progress({ step }: { step: 1 | 2 | 3 }) {
  const { tx, n } = useI18n();
  return (
    <div className="flex flex-col gap-2">
      <div className="flex justify-between text-sm font-bold">
        <span>{tx(`ধাপ ${n(step)}/৩`, `Step ${step} of 3`)}</span>
        {step === 3 && <span className="text-muted">{tx('প্রায় শেষ!', 'Almost done')}</span>}
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface2"><div className="h-2 rounded-full bg-brand transition-[width]" style={{ width: `${(step / 3) * 100}%` }} /></div>
    </div>
  );
}

function OfferSms({ checked, onChange }: { checked: boolean; onChange: (on: boolean) => void }) {
  const { tx } = useI18n();
  return (
    <div className="flex items-center gap-4 rounded-[18px] border border-line bg-surface px-4 py-3.5">
      <div className="flex-1">
        <p className="font-bold">{tx('অফারের SMS পেতে চাই', 'Send me offers by SMS')}</p>
        <p className="text-[13px] text-muted">{tx('যেকোনো সময় বন্ধ করা যাবে', 'You can turn this off anytime')}</p>
      </div>
      <Switch checked={checked} onChange={onChange} label={tx('অফারের SMS', 'Offer SMS')} />
    </div>
  );
}

const NAME_MISSING: Text = { bn: 'আপনার নাম লিখুন', en: 'Enter your name' };
const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim();

/** Puts a changed profile everywhere it is shown: the session, and the wallet the app opens with. */
async function shareProfile(me: MeDto) {
  await mutate<SessionDto>(SESSION_KEY, (s) => ({ staff: s?.staff ?? null, google: null, customer: me }), { revalidate: false });
  await mutate('/api/me/wallet');
}

/**
 * The first-time setup (CU-02), for everybody who opens the app the first time: name and date of birth, then a password.
 *
 * - Signed up with a phone number, or added by a cashier: the number was just confirmed on the sign-up screen (step 1), so
 *   this starts at the details. A cashier's customer finds their name filled in.
 * - Came from Google: there is no account yet. The name is Google's, the phone number is asked here and confirmed with a
 *   code, and only then does the card exist.
 *
 * Everything is saved together at the end. The date of birth can never be changed afterwards, and the screen says so.
 */
function FirstSetup({ customer, google }: { customer: MeDto | null; google: SessionDto['google'] }) {
  const { tx, l, lang } = useI18n();
  const router = useRouter();
  const { refresh } = useSession();
  const code = usePhoneCode();
  const fresh = useNewPassword();
  /** Set once at the start: a Google sign-up gets a session half way through, and its steps must not renumber. */
  const [viaGoogle] = useState(!customer);
  const [step, setStep] = useState<'details' | 'code' | 'password'>('details');
  const [name, setName] = useState(customer?.name ?? google?.name ?? '');
  const [birthday, setBirthday] = useState('');
  const [offers, setOffers] = useState(true);
  const [problem, setProblem] = useState<{ field: 'name' | 'birthday' | 'form'; text: Text } | null>(null);
  const [busy, setBusy] = useState(false);
  const error = (field: 'name' | 'birthday' | 'form') => (problem?.field === field ? l(problem.text) : undefined);

  const detailsDone = async () => {
    if (cleanName(name).length < 2) return setProblem({ field: 'name', text: NAME_MISSING });
    if (!customer?.birthday) {
      if (!birthday) return setProblem({ field: 'birthday', text: { bn: 'জন্মতারিখ দিন: দিন, মাস ও বছর', en: 'Choose your date of birth: day, month and year' } });
      if (birthday >= dhakaDayKey(new Date())) return setProblem({ field: 'birthday', text: { bn: 'তারিখটি ঠিক নয়', en: 'That date cannot be right' } });
    }
    setProblem(null);
    if (!customer) {
      if (await code.send()) setStep('code');
    } else if (customer.hasPassword) await save(customer);
    else setStep('password');
  };

  /** Google only: confirming the number opens the card (or finds the one already there) and links Google to it. */
  const confirmPhone = async (typed = code.readCode()) => {
    if (!typed || !code.challenge || busy) return;
    setBusy(true);
    try {
      await api.post('/api/auth/otp/verify', { challengeId: code.challenge.challengeId, code: typed, language: lang, google: true });
      const me = (await refresh())?.customer;
      if (me?.setupComplete) return router.replace('/cards');
      if (me?.hasPassword) return await save(me);
      setStep('password');
      setBusy(false);
    } catch (e) {
      code.setCodeError(errorText(e));
      setBusy(false);
    }
  };

  const save = async (me: MeDto | null, password?: string) => {
    setBusy(true);
    setProblem(null);
    try {
      // A date of birth that is already saved stays as it is, so it is not sent again.
      const saved = await api.post<MeDto>('/api/me/setup', { name: cleanName(name), smsConsent: offers, language: lang, ...(me?.birthday ? {} : { birthday }), ...(password ? { password } : {}) });
      await shareProfile(saved);
      router.replace('/cards');
    } catch (e) {
      if (!fresh.fail(e)) setProblem({ field: 'form', text: errorText(e) });
      setBusy(false);
    }
  };

  const choosePassword = () => {
    const password = fresh.read(customer?.phone);
    if (password && !busy) void save(customer, password);
  };

  if (step === 'code') {
    return (
      <Form onSubmit={() => void confirmPhone()}>
        <Progress step={2} />
        <PhoneCodeStep code={code} title={tx('মোবাইল নম্বর যাচাই করুন', 'Verify your mobile number')} onBack={() => { code.restart(); setStep('details'); }} onComplete={(typed) => void confirmPhone(typed)}>
          <Button type="submit" size="lg" disabled={busy}>{busy ? tx('যাচাই হচ্ছে…', 'Checking…') : tx('যাচাই করুন', 'Verify')}</Button>
        </PhoneCodeStep>
      </Form>
    );
  }

  if (step === 'password') {
    return (
      <Form onSubmit={choosePassword}>
        <Progress step={3} />
        <Hero title={tx('পাসওয়ার্ড দিন', 'Choose a password')} text={tx('পরের বার মোবাইল নম্বর ও এই পাসওয়ার্ড দিয়ে লগইন করবেন।', 'Next time, sign in with your mobile number and this password.')} />
        {/* For the browser's password manager: the number this password belongs to. */}
        <input type="text" name="username" autoComplete="username" value={customer?.phone ?? ''} readOnly hidden />
        <NewPasswordFields fresh={fresh} autoFocus />
        {error('form') && <Notice tone="danger">{error('form')}</Notice>}
        <Button type="submit" size="lg" disabled={busy}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : tx('শুরু করুন', 'Get started')}</Button>
        {!viaGoogle && <Button variant="ghost" onClick={() => setStep('details')} disabled={busy}><ArrowLeft size={18} aria-hidden="true" />{tx('আগের ধাপ', 'Back')}</Button>}
      </Form>
    );
  }

  return (
    <Form onSubmit={() => void detailsDone()}>
      <Progress step={viaGoogle ? 1 : 2} />
      <Hero title={tx('স্বাগতম!', 'Welcome!')} text={tx('আপনার সম্পর্কে একটু বলুন, চা জয় যেন আপনাকে চিনতে পারে।', 'Tell us a little about you so ChaJoy can recognise you.')} />
      <Field id="name" label={tx('আপনার নাম', 'Your name')} hint={!customer && google?.name ? tx('Google থেকে নেওয়া। চাইলে বদলে নিন।', 'Taken from Google. Change it if you like.') : undefined} error={error('name')}>
        <input id="name" autoComplete="name" maxLength={80} placeholder={tx('তানভীর আহমেদ', 'Tanvir Ahmed')} value={name} onChange={(e) => { setName(e.target.value); setProblem(null); }} className={inputClass} />
      </Field>
      {customer ? (
        <Locked label={tx('মোবাইল নম্বর', 'Mobile number')} value={tx(bnDigits(formatPhone(customer.phone)), formatPhone(customer.phone))} note={tx('যাচাই করা', 'Verified')} />
      ) : (
        <PhoneField id="phone" value={code.phone} onChange={code.setPhone} hint={tx('যাচাই করতে এই নম্বরে একটি ৬ সংখ্যার কোড পাঠানো হবে', 'We’ll send a 6-digit code to this number to verify it')} error={code.phoneError ? l(code.phoneError) : undefined} />
      )}
      {customer?.birthday ? (
        <Locked label={tx('জন্মতারিখ', 'Date of birth')} value={l(fullBirthday(customer.birthday))} note={tx('এটি আর বদলানো যায় না', 'This cannot be changed')} />
      ) : (
        <div className="flex flex-col gap-2.5">
          <Field id="bday" label={tx('জন্মতারিখ', 'Date of birth')} error={error('birthday')} hint={<span className="flex items-start gap-1.5"><Cake size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{tx('জন্মদিনে চা জয় বিশেষ রিওয়ার্ড দিতে পারে', 'ChaJoy can send you a birthday reward')}</span>}>
            <BirthdayPicker id="bday" value={birthday} onChange={(v) => { setBirthday(v); setProblem(null); }} />
          </Field>
          <p className="flex items-start gap-2 rounded-2xl bg-tangerine-soft px-4 py-3 text-[15px] font-bold text-warn">
            <TriangleAlert size={20} className="mt-px shrink-0" aria-hidden="true" />
            {tx('জন্মতারিখ পরে আর বদলানো যাবে না। এগোনোর আগে ভালো করে দেখে নিন।', 'You won’t be able to change your date of birth later. Check it before you go on.')}
          </p>
        </div>
      )}
      <OfferSms checked={offers} onChange={setOffers} />
      {error('form') && <Notice tone="danger">{error('form')}</Notice>}
      <Button type="submit" size="lg" disabled={busy || code.sending}>{code.sending ? tx('পাঠানো হচ্ছে…', 'Sending…') : customer ? tx('এগিয়ে যান', 'Continue') : tx('নম্বর যাচাই করুন', 'Verify my number')}</Button>
    </Form>
  );
}

/** "Edit profile" later on: the name and offer SMS. The date of birth is shown, locked. */
function EditProfile({ customer }: { customer: MeDto }) {
  const { tx, l, lang } = useI18n();
  const router = useRouter();
  const [name, setName] = useState(customer.name ?? '');
  const [offers, setOffers] = useState(customer.smsConsent);
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (cleanName(name).length < 2) return setError(NAME_MISSING);
    setBusy(true);
    setError(null);
    try {
      await shareProfile(await api.patch<MeDto>('/api/me', { name: cleanName(name), smsConsent: offers, language: lang }));
      router.push('/profile');
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <Form onSubmit={() => void save()}>
      <Link href="/profile" className="inline-flex min-h-10 items-center gap-1.5 self-start text-[15px] font-bold">
        <ArrowLeft size={18} aria-hidden="true" />
        {tx('প্রোফাইলে ফিরুন', 'Back to profile')}
      </Link>
      <Hero title={tx('আপনার তথ্য', 'Your details')} text={tx('নাম বা SMS-এর পছন্দ বদলান।', 'Change your name or SMS choice.')} />
      <Field id="name" label={tx('আপনার নাম', 'Your name')} error={error ? l(error) : undefined}>
        <input id="name" autoComplete="name" maxLength={80} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} className={inputClass} />
      </Field>
      {customer.birthday && <Locked label={tx('জন্মতারিখ', 'Date of birth')} value={l(fullBirthday(customer.birthday))} note={tx('এটি আর বদলানো যায় না', 'This cannot be changed')} />}
      <OfferSms checked={offers} onChange={setOffers} />
      <Button type="submit" size="lg" disabled={busy}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : tx('সেভ করুন', 'Save')}</Button>
    </Form>
  );
}

export default function SetupPage() {
  const router = useRouter();
  const { customer, google, loading, error } = useSession();
  /** Which of the two this visit is, decided once: finishing the setup must not flash the edit screen on the way out. */
  const [mode, setMode] = useState<'first' | 'edit' | null>(null);

  useEffect(() => {
    if (loading || error || mode) return;
    if (customer) setMode(customer.setupComplete ? 'edit' : 'first');
    else if (google) setMode('first');
    else router.replace('/auth/signup'); // nobody is signing up here
  }, [loading, error, mode, customer, google, router]);

  if (mode === 'edit' && customer) return <EditProfile customer={customer} />;
  if (mode === 'first') return <FirstSetup customer={customer} google={google} />;
  return <PenguinLoader size="lg" className="flex-1" />;
}
