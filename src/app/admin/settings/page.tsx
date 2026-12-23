'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useSWRConfig } from 'swr';
import { Facebook, FileText, Gift, HelpCircle, LogOut, Phone, Printer, QrCode, Shield, Timer, Undo2, UserX } from 'lucide-react';
import { BrandIcon } from '@/components/brand';
import { ChangePasswordButton } from '@/components/change-password';
import { LoadError, Skeleton } from '@/components/admin-feedback';
import { AdminHeader } from '@/components/admin-header';
import { Badge, Button, ButtonLink, Card, Notice, inputClass } from '@/components/ui';
import { issueFields } from '@/lib/api/admin-config';
import { useCan } from '@/lib/api/admin-customers';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import { signOut, useSession } from '@/lib/api/session';
import { ADMIN_SETTINGS_KEY, PUBLIC_SETTINGS_KEY, useAdminSettings } from '@/lib/api/settings';
import { formatPhone } from '@/lib/domain/phone';
import { SETTING_LIMITS, type AppSettings } from '@/lib/domain/settings';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';

type NumberKey = keyof typeof SETTING_LIMITS;
type TextKey = 'contactPhone' | 'facebookUrl' | 'helpUrl' | 'privacyUrl' | 'termsUrl';
/** What the form holds: every value as typed. */
type Draft = Record<TextKey | NumberKey, string>;

const toDraft = (s: AppSettings): Draft => ({
  contactPhone: s.contactPhone ? formatPhone(s.contactPhone).replace(/^\+880\s?/, '0') : '',
  facebookUrl: s.facebookUrl ?? '',
  helpUrl: s.helpUrl ?? '',
  privacyUrl: s.privacyUrl ?? '',
  termsUrl: s.termsUrl ?? '',
  rewardValidDays: String(s.rewardValidDays),
  inactiveAfterDays: String(s.inactiveAfterDays),
  undoMinutes: String(s.undoMinutes),
  staffIdleMinutes: String(s.staffIdleMinutes),
});

/** One setting: icon, label, what it does, and its control on the right (or below on a phone). */
function Row({ icon, color, label, sub, children, htmlFor }: { icon: ReactNode; color: string; label: string; sub: string; children: ReactNode; htmlFor?: string }) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-t border-line py-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-xl text-navy" style={{ background: color }}>{icon}</span>
      <label htmlFor={htmlFor} className="min-w-0 flex-[1_1_200px]">
        <span className="block font-semibold">{label}</span>
        <span className="block text-[13px] text-muted">{sub}</span>
      </label>
      <div className="flex-[1_1_220px]">{children}</div>
    </div>
  );
}

/**
 * The owner's settings: how customers reach ChaJoy, and the rules that used to be fixed in the code. Everything here is
 * saved to the server, shown to customers or applied at the counter, and every change is in the activity log.
 * Outlets have their own page (Outlets); the SMS balance is on the SMS page.
 */
export default function SettingsPage() {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const { staff } = useSession();
  const owner = can('settings.manage');
  const { mutate } = useSWRConfig();
  const { settings, error, mutate: reload } = useAdminSettings();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<Text | null>(null);
  const [badFields, setBadFields] = useState<string[]>([]);

  useEffect(() => {
    if (settings && !draft) setDraft(toDraft(settings));
  }, [settings, draft]);

  const dirty = !!(settings && draft && JSON.stringify(toDraft(settings)) !== JSON.stringify(draft));
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => {
    setDraft((d) => (d ? { ...d, [key]: e.target.value } : d));
    setSaved(false);
    setProblem(null);
    setBadFields((f) => f.filter((x) => x !== key));
  };

  const save = async () => {
    if (!draft || saving) return;
    const numbers = Object.fromEntries((Object.keys(SETTING_LIMITS) as NumberKey[]).map((k) => [k, Number(draft[k].replace(/[০-৯]/g, (d) => String('০১২৩৪৫৬৭৮৯'.indexOf(d))))]));
    const out = (Object.keys(SETTING_LIMITS) as NumberKey[]).filter((k) => !Number.isInteger(numbers[k]) || numbers[k] < SETTING_LIMITS[k].min || numbers[k] > SETTING_LIMITS[k].max);
    if (out.length) {
      setBadFields(out);
      return setProblem({ bn: 'লাল চিহ্নিত সংখ্যাগুলো সীমার মধ্যে দিন', en: 'Bring the numbers marked in red within their limits' });
    }
    setSaving(true);
    setProblem(null);
    setBadFields([]);
    try {
      const body = { contactPhone: draft.contactPhone, facebookUrl: draft.facebookUrl, helpUrl: draft.helpUrl, privacyUrl: draft.privacyUrl, termsUrl: draft.termsUrl, ...numbers };
      const next = await api.put<AppSettings>(ADMIN_SETTINGS_KEY, body);
      await Promise.all([reload(next, { revalidate: false }), mutate(PUBLIC_SETTINGS_KEY)]);
      setDraft(toDraft(next));
      setSaved(true);
    } catch (e) {
      setBadFields(issueFields(e));
      setProblem(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const field = (key: keyof Draft, props: { placeholder?: string; type?: string; inputMode?: 'numeric' | 'tel' | 'url'; suffix?: Text }) => (
    <div className="flex items-center gap-2">
      <input
        id={`s-${key}`}
        type={props.type ?? 'text'}
        inputMode={props.inputMode}
        value={draft?.[key] ?? ''}
        onChange={set(key)}
        disabled={!owner || !draft}
        placeholder={props.placeholder}
        aria-invalid={badFields.includes(key) || undefined}
        className={cn(inputClass, 'h-11', props.suffix && 'w-[110px]', badFields.includes(key) && 'border-danger')}
      />
      {props.suffix && <span className="text-sm text-muted">{l(props.suffix)}</span>}
    </div>
  );
  /** "7–365 days" in both languages, for the line under a setting. */
  const range = (key: NumberKey, unit: Text): Text => ({
    bn: `${n(SETTING_LIMITS[key].min)}–${n(SETTING_LIMITS[key].max)} ${unit.bn}`,
    en: `${SETTING_LIMITS[key].min}–${SETTING_LIMITS[key].max} ${unit.en}`,
  });
  const days: Text = { bn: 'দিন', en: 'days' };
  const minutes: Text = { bn: 'মিনিট', en: 'minutes' };

  const [confirmOut, setConfirmOut] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const logOutEverywhere = () => {
    if (signingOut) return;
    setSigningOut(true);
    // The browser goes to the sign-in screen when this is done, whether or not the request worked.
    void signOut('staff', true).catch(() => undefined);
  };

  return (
    <>
      <AdminHeader
        title={tx('সেটিংস', 'Settings')}
        subtitle={tx('যোগাযোগ, লিংক, কাউন্টারের নিয়ম ও নিরাপত্তা', 'Contact, links, counter rules and security')}
        actions={owner && <Button size="sm" onClick={() => void save()} disabled={!dirty || saving}>{saving ? tx('সেভ হচ্ছে…', 'Saving…') : tx('সেটিংস সেভ করুন', 'Save settings')}</Button>}
      />
      {saved && <Notice>{tx('সেটিংস সেভ হয়েছে। গ্রাহকরা এক মিনিটের মধ্যে নতুন তথ্য দেখবেন।', 'Settings saved. Customers see the new details within a minute.')}</Notice>}
      {problem && <p role="alert" className="rounded-2xl bg-danger-soft px-4 py-3 text-[15px] font-bold text-danger">{l(problem)}</p>}
      {!owner && <Notice tone="warn">{tx('সেটিংস শুধু অ্যাডমিন বদলাতে পারেন।', 'Only an admin can change settings.')}</Notice>}

      {error && !settings ? (
        <LoadError error={error} onRetry={() => void reload()} />
      ) : !draft ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-4"><span className="sr-only">{tx('লোড হচ্ছে…', 'Loading…')}</span><Skeleton className="h-72 rounded-card" /><Skeleton className="h-56 rounded-card" /></div>
      ) : (
        <div className="flex flex-wrap items-start gap-[18px]">
          <div className="flex min-w-0 flex-[3_1_460px] flex-col gap-[18px]">
            <Card className="px-5 pb-2 pt-4">
              <h2 className="text-lg font-bold">{tx('গ্রাহকের জন্য যোগাযোগ ও লিংক', 'Contact and links for customers')}</h2>
              <p className="mb-3 text-[13px] text-muted">{tx('গ্রাহক অ্যাপের প্রোফাইলে "সাহায্য" অংশে আর লগইন পেজে দেখায়। খালি রাখলে দেখায় না।', 'Shown under Help in the customer app’s Profile and on the sign-in page. Leave a box empty to hide it.')}</p>
              <Row htmlFor="s-contactPhone" icon={<Phone size={18} aria-hidden="true" />} color="#97C334" label={tx('যোগাযোগের নম্বর', 'Contact number')} sub={tx('গ্রাহক "কল করুন" চাপলে এই নম্বরে কল যাবে', 'Customers tap "Call ChaJoy" to ring it')}>
                {field('contactPhone', { placeholder: '01712-345678', type: 'tel', inputMode: 'tel' })}
              </Row>
              <Row htmlFor="s-facebookUrl" icon={<Facebook size={18} aria-hidden="true" />} color="#C5E47D" label={tx('ফেসবুক পেজ', 'Facebook page')} sub={tx('চা জয়-এর ফেসবুক পেজের লিংক', "Link to ChaJoy's Facebook page")}>
                {field('facebookUrl', { placeholder: 'https://facebook.com/…', inputMode: 'url' })}
              </Row>
              <Row htmlFor="s-helpUrl" icon={<HelpCircle size={18} aria-hidden="true" />} color="#F5D900" label={tx('সাহায্যের পেজ', 'Help page')} sub={tx('প্রশ্ন ও উত্তর বা সাপোর্ট পেজ', 'Questions and answers or a support page')}>
                {field('helpUrl', { placeholder: 'https://…', inputMode: 'url' })}
              </Row>
              <Row htmlFor="s-privacyUrl" icon={<Shield size={18} aria-hidden="true" />} color="#C5E47D" label={tx('প্রাইভেসি পলিসি', 'Privacy policy')} sub={tx('লগইন পেজেও লিংক থাকবে', 'Also linked on the sign-in page')}>
                {field('privacyUrl', { placeholder: 'https://…', inputMode: 'url' })}
              </Row>
              <Row htmlFor="s-termsUrl" icon={<FileText size={18} aria-hidden="true" />} color="#F5D900" label={tx('শর্তাবলী', 'Terms of service')} sub={tx('লগইন পেজেও লিংক থাকবে', 'Also linked on the sign-in page')}>
                {field('termsUrl', { placeholder: 'https://…', inputMode: 'url' })}
              </Row>
            </Card>

            <Card className="px-5 pb-2 pt-4">
              <h2 className="mb-3 text-lg font-bold">{tx('রিওয়ার্ড ও গ্রাহক', 'Rewards and customers')}</h2>
              <Row htmlFor="s-rewardValidDays" icon={<Gift size={18} aria-hidden="true" />} color="#FF8A9A" label={tx('রিওয়ার্ড কতদিন চলবে', 'Card reward is valid for')} sub={tx(`কার্ড পূর্ণ হলে পাওয়া রিওয়ার্ড। নতুন রিওয়ার্ডে প্রযোজ্য। ${range('rewardValidDays', days).bn}`, `The reward from a full card. Applies to new rewards. ${range('rewardValidDays', days).en}`)}>
                {field('rewardValidDays', { inputMode: 'numeric', suffix: days })}
              </Row>
              <Row htmlFor="s-inactiveAfterDays" icon={<UserX size={18} aria-hidden="true" />} color="#F5D900" label={tx('কতদিন না এলে নিষ্ক্রিয়', 'Inactive after')} sub={tx(`গ্রাহক তালিকার "আসেননি" ফিল্টার আর "অনেকদিন আসেননি" SMS-এ। ${range('inactiveAfterDays', days).bn}`, `For the customer list's "Not seen" filter and the "lapsed" SMS audience. ${range('inactiveAfterDays', days).en}`)}>
                {field('inactiveAfterDays', { inputMode: 'numeric', suffix: days })}
              </Row>
            </Card>

            <Card className="px-5 pb-2 pt-4">
              <h2 className="mb-3 text-lg font-bold">{tx('কাউন্টার ও নিরাপত্তা', 'Counter and security')}</h2>
              <Row htmlFor="s-undoMinutes" icon={<Undo2 size={18} aria-hidden="true" />} color="#C5E47D" label={tx('স্ট্যাম্প বাতিলের সময়', 'Undo window')} sub={tx(`ক্যাশিয়ার এতক্ষণের মধ্যে নিজের দেওয়া স্ট্যাম্প বাতিল করতে পারবেন। ${range('undoMinutes', minutes).bn}`, `How long a cashier can undo stamps they just gave. ${range('undoMinutes', minutes).en}`)}>
                {field('undoMinutes', { inputMode: 'numeric', suffix: minutes })}
              </Row>
              <Row htmlFor="s-staffIdleMinutes" icon={<Timer size={18} aria-hidden="true" />} color="#F5D900" label={tx('নিষ্ক্রিয় থাকলে লগআউট', 'Sign staff out after')} sub={tx(`এতক্ষণ অ্যাপ ব্যবহার না করলে স্টাফ লগআউট হবেন, যদি না লগইনের সময় “মনে রাখুন”-এ টিক দেন। পরের লগইন থেকে প্রযোজ্য। ${range('staffIdleMinutes', minutes).bn}`, `Staff are signed out after this long without using the app, unless they ticked “Remember me”. From their next sign-in. ${range('staffIdleMinutes', minutes).en}`)}>
                {field('staffIdleMinutes', { inputMode: 'numeric', suffix: minutes })}
              </Row>
              <div className="flex min-h-16 items-center gap-3 border-t border-line py-2">
                <span className="flex size-9 shrink-0 items-center justify-center rounded-xl text-navy" style={{ background: '#97C334' }}><Shield size={18} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{tx('দুই ধাপে লগইন', 'Two-step login')}</span>
                  <span className="block text-[13px] text-muted">{tx('ক্যাশিয়ার ছাড়া সবাইকে পাসওয়ার্ডের পর SMS কোডও দিতে হয়। এটি বন্ধ করা যায় না।', 'Everyone but cashiers enters a code after the password. It cannot be switched off.')}</span>
                </span>
                <Badge tone="brand">{tx('সবসময় চালু', 'Always on')}</Badge>
              </div>
            </Card>
            {owner && (
              <div className="flex justify-end">
                <Button onClick={() => void save()} disabled={!dirty || saving}>{saving ? tx('সেভ হচ্ছে…', 'Saving…') : tx('সেটিংস সেভ করুন', 'Save settings')}</Button>
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-[18px]">
            <Card className="flex items-center gap-4">
              <BrandIcon size={72} className="shrink-0 rounded-full" />
              <div className="min-w-0">
                <h2 className="text-lg font-bold">{tx('চা জয় · ChaJoy', 'ChaJoy · চা জয়')}</h2>
                <p className="text-sm text-muted">{tx('গ্রাহকের কার্ড, অ্যাপ আর QR পোস্টারে এই লোগো ও নাম থাকে।', 'This logo and name appear on customer cards, in the app and on the QR poster.')}</p>
              </div>
            </Card>

            <section aria-label={tx('কাউন্টার QR পোস্টার', 'Counter QR poster')} className="flex flex-wrap items-center gap-4 rounded-card bg-tangerine p-5 text-navy">
              <div aria-hidden="true" className="flex h-[136px] w-24 shrink-0 flex-col items-center justify-center gap-2 rounded-xl bg-[#97C334] text-navy shadow-[0_8px_18px_rgba(23,23,23,0.25)]">
                <span className="flex size-[60px] items-center justify-center rounded-[10px] bg-white text-navy"><QrCode size={40} aria-hidden="true" /></span>
                <span className="text-[10px] font-extrabold">{tx('স্ক্যান করুন', 'SCAN ME')}</span>
              </div>
              <div className="flex flex-[1_1_160px] flex-col items-start gap-2">
                <h2 className="text-lg font-bold">{tx('কাউন্টার QR পোস্টার', 'Counter QR poster')}</h2>
                <p className="text-sm">{tx('গ্রাহক স্ক্যান করলেই চা জয় কার্ড খুলতে পারবেন। প্রিন্ট করে প্রতিটি কাউন্টারে রাখুন।', 'Customers scan it to open their ChaJoy card. Print one for each counter.')}</p>
                <div className="flex flex-wrap gap-2">
                  <ButtonLink href="/standee?size=a5" target="_blank" size="sm" className="bg-navy text-white shadow-none"><Printer size={16} aria-hidden="true" />A5</ButtonLink>
                  <ButtonLink href="/standee?size=a4" target="_blank" size="sm" variant="secondary" className="border-navy bg-transparent text-navy">A4</ButtonLink>
                </div>
              </div>
            </section>

            <Card className="px-5 py-2">
              <h2 className="my-3 text-lg font-bold">{tx('আপনার অ্যাকাউন্ট', 'Your account')}</h2>
              <div className="flex min-h-16 items-center gap-3 border-t border-line py-2">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{tx('আপনার পাসওয়ার্ড', 'Your password')}</span>
                  <span className="block text-[13px] text-muted">{tx('বদলালে অন্য সব ডিভাইস থেকে লগআউট হবে।', 'Changing it signs you out on your other devices.')}</span>
                </span>
                <ChangePasswordButton whose="staff" phone={staff?.phone} />
              </div>
              {confirmOut ? (
                <div className="flex flex-col gap-3 border-t border-line py-3">
                  <p className="text-sm font-semibold">{tx('আপনার অ্যাকাউন্ট সব ডিভাইস থেকে লগআউট হবে, এই ডিভাইসসহ। আবার লগইন করতে হবে।', 'Your account will be signed out on every device, including this one. You will need to sign in again.')}</p>
                  <div className="flex flex-wrap gap-2.5">
                    <Button variant="danger" size="sm" onClick={logOutEverywhere} disabled={signingOut}>{signingOut ? tx('লগআউট হচ্ছে…', 'Signing out…') : tx('হ্যাঁ, সব জায়গা থেকে লগআউট', 'Yes, log out everywhere')}</Button>
                    <Button variant="secondary" size="sm" onClick={() => setConfirmOut(false)} disabled={signingOut}>{tx('বাতিল', 'Cancel')}</Button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmOut(true)} className="flex min-h-[60px] w-full items-center gap-3 border-t border-line text-left font-semibold">
                  <span className="flex size-9 items-center justify-center rounded-xl bg-line2 text-navy"><LogOut size={18} aria-hidden="true" /></span>
                  {tx('সব ডিভাইস থেকে লগআউট', 'Log out of all devices')}
                </button>
              )}
            </Card>
          </div>
        </div>
      )}
    </>
  );
}
