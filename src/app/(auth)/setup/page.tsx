'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, Cake } from 'lucide-react';
import { Button, Field, Switch, inputClass } from '@/components/ui';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { useSession } from '@/lib/api/session';
import type { MeDto } from '@/lib/contracts/dto';
import { useI18n, type Text } from '@/lib/i18n';
import { mutate } from 'swr';

const MONTHS = [
  ['জানুয়ারি', 'January'], ['ফেব্রুয়ারি', 'February'], ['মার্চ', 'March'], ['এপ্রিল', 'April'], ['মে', 'May'], ['জুন', 'June'],
  ['জুলাই', 'July'], ['আগস্ট', 'August'], ['সেপ্টেম্বর', 'September'], ['অক্টোবর', 'October'], ['নভেম্বর', 'November'], ['ডিসেম্বর', 'December'],
] as const;
const daysIn = (month: number, year: number) => new Date(Date.UTC(year || 2000, month, 0)).getUTCDate();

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
  const composed = parts.y && parts.m && parts.d ? `${parts.y}-${parts.m.padStart(2, '0')}-${parts.d.padStart(2, '0')}` : '';

  // The saved birthday arrives after the first render when editing.
  useEffect(() => {
    if (value && value !== composed) setParts(split(value));
  }, [value]);

  const set = (key: 'd' | 'm' | 'y', v: string) => {
    const next = { ...parts, [key]: v };
    const max = next.m ? daysIn(Number(next.m), Number(next.y)) : 31;
    if (next.d && Number(next.d) > max) next.d = String(max);
    setParts(next);
    onChange(next.y && next.m && next.d ? `${next.y}-${next.m.padStart(2, '0')}-${next.d.padStart(2, '0')}` : '');
  };

  const thisYear = new Date().getFullYear();
  const max = parts.m ? daysIn(Number(parts.m), Number(parts.y)) : 31;
  const select = `${inputClass} appearance-none bg-[length:16px] bg-[right_12px_center] bg-no-repeat pr-9`;
  const arrow = { backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%234e6170' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")" };
  return (
    <div className="grid grid-cols-[minmax(0,0.8fr)_minmax(0,1.4fr)_minmax(0,1fr)] gap-2">
      <select id={id} aria-label={tx('দিন', 'Day')} value={parts.d} onChange={(e) => set('d', e.target.value)} className={select} style={arrow}>
        <option value="">{tx('দিন', 'Day')}</option>
        {Array.from({ length: max }, (_, i) => <option key={i} value={String(i + 1)}>{n(i + 1)}</option>)}
      </select>
      <select aria-label={tx('মাস', 'Month')} value={parts.m} onChange={(e) => set('m', e.target.value)} className={select} style={arrow}>
        <option value="">{tx('মাস', 'Month')}</option>
        {MONTHS.map(([bn, en], i) => <option key={en} value={String(i + 1)}>{lang === 'bn' ? bn : en}</option>)}
      </select>
      <select aria-label={tx('বছর', 'Year')} value={parts.y} onChange={(e) => set('y', e.target.value)} className={select} style={arrow}>
        <option value="">{tx('বছর', 'Year')}</option>
        {Array.from({ length: 100 }, (_, i) => thisYear - i).map((y) => <option key={y} value={String(y)}>{n(String(y))}</option>)}
      </select>
    </div>
  );
}

/**
 * The profile step after the first sign-in (CU-02), and the "edit profile" screen later: a name, an optional birthday and
 * whether offer SMS are allowed (BR-22: asked separately, off until the customer says yes).
 */
export default function SetupPage() {
  const { tx, l, lang } = useI18n();
  const router = useRouter();
  const { customer, loading } = useSession();
  const editing = !!customer?.profileComplete;
  const [name, setName] = useState('');
  const [birthday, setBirthday] = useState('');
  const [offers, setOffers] = useState(true);
  const [error, setError] = useState<Text | null>(null);
  const [busy, setBusy] = useState(false);
  const [filled, setFilled] = useState(false);

  // When coming back to edit, start from what is saved.
  useEffect(() => {
    if (!customer || filled) return;
    setFilled(true);
    if (customer.profileComplete) {
      setName(customer.name ?? '');
      setBirthday(customer.birthday ?? '');
      setOffers(customer.smsConsent);
    }
  }, [customer, filled]);

  const save = async () => {
    const trimmed = name.replace(/\s+/g, ' ').trim();
    if (trimmed.length < 2) return setError({ bn: 'আপনার নাম লিখুন', en: 'Enter your name' });
    setBusy(true);
    setError(null);
    try {
      const me = await api.patch<MeDto>('/api/me', { name: trimmed, birthday: birthday || null, smsConsent: offers, language: lang });
      await mutate('/api/auth/session', { customer: me, staff: null }, { revalidate: true });
      await mutate('/api/me/wallet');
      router.push(editing ? '/profile' : '/cards');
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  };

  return (
    <form
      className="mx-auto flex w-full max-w-[560px] flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      {editing && (
        <Link href="/profile" className="inline-flex min-h-10 items-center gap-1.5 self-start text-[15px] font-bold">
          <ArrowLeft size={18} aria-hidden="true" />
          {tx('প্রোফাইলে ফিরুন', 'Back to profile')}
        </Link>
      )}
      {!editing && (
        <div className="flex flex-col gap-2">
          <div className="flex justify-between text-sm font-bold">
            <span>{tx('ধাপ ২/২', 'Step 2 of 2')}</span>
            <span className="text-muted">{tx('প্রায় শেষ!', 'Almost done')}</span>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-surface2"><div className="h-2 w-full rounded-full bg-brand" /></div>
        </div>
      )}
      <div className="relative overflow-hidden rounded-[26px] bg-tangerine p-6 text-navy">
        <span aria-hidden="true" className="absolute -right-8 -top-8 size-[120px] rounded-full bg-rose" />
        <span aria-hidden="true" className="absolute -bottom-10 right-[70px] size-20 rounded-full bg-[#97C334]" />
        <h1 className="relative max-w-[70%] font-display text-[32px] font-extrabold leading-tight">{editing ? tx('আপনার তথ্য', 'Your details') : tx('স্বাগতম!', 'Welcome!')}</h1>
        <p className="relative mt-1.5 max-w-[70%] font-medium">{editing ? tx('নাম, জন্মদিন বা SMS-এর পছন্দ বদলান।', 'Change your name, birthday or SMS choice.') : tx('আপনার নামটা বলুন, চা জয় যেন আপনাকে চিনতে পারে।', 'Tell us your name so ChaJoy can recognise you.')}</p>
      </div>
      <Field id="name" label={tx('আপনার নাম', 'Your name')} error={error ? l(error) : undefined}>
        <input id="name" autoComplete="name" placeholder={tx('তানভীর আহমেদ', 'Tanvir Ahmed')} value={name} onChange={(e) => { setName(e.target.value); setError(null); }} className={inputClass} disabled={loading} />
      </Field>
      <Field
        id="bday"
        label={<>{tx('জন্মদিন', 'Birthday')} <span className="font-medium text-muted">{tx('(ঐচ্ছিক)', '(optional)')}</span></>}
        hint={<span className="flex items-start gap-1.5"><Cake size={18} className="mt-0.5 shrink-0" aria-hidden="true" />{tx('জন্মদিনে চা জয় বিশেষ রিওয়ার্ড দিতে পারে', 'ChaJoy can send you a birthday reward')}</span>}
      >
        <BirthdayPicker id="bday" value={birthday} onChange={setBirthday} />
      </Field>
      <div className="flex items-center gap-4 rounded-[18px] border border-line bg-surface px-4 py-3.5">
        <div className="flex-1">
          <p className="font-bold">{tx('অফারের SMS পেতে চাই', 'Send me offers by SMS')}</p>
          <p className="text-[13px] text-muted">{tx('যেকোনো সময় বন্ধ করা যাবে', 'You can turn this off anytime')}</p>
        </div>
        <Switch checked={offers} onChange={setOffers} label={tx('অফারের SMS', 'Offer SMS')} />
      </div>
      <Button type="submit" size="lg" disabled={busy || loading}>{busy ? tx('সেভ হচ্ছে…', 'Saving…') : editing ? tx('সেভ করুন', 'Save') : tx('শুরু করুন', 'Get started')}</Button>
    </form>
  );
}
