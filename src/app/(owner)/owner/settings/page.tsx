'use client';

import { useState } from 'react';
import { useSWRConfig } from 'swr';
import { Clock, LogOut, MapPin, Pencil, Plus, Printer, QrCode, Shield, Store } from 'lucide-react';
import { BrandIcon } from '@/components/brand';
import { ChangePinButton } from '@/components/change-pin';
import { LoadError, Skeleton } from '@/components/owner-feedback';
import { OwnerHeader } from '@/components/owner-header';
import { Badge, Button, ButtonLink, Card, Field, Notice, inputClass } from '@/components/ui';
import { ADMIN_BRANCHES_KEY, useAdminBranches, useCan, type AdminBranchView } from '@/lib/api/admin-customers';
import { api } from '@/lib/api/client';
import { signOut } from '@/lib/api/session';
import type { BranchDto } from '@/lib/contracts/dto';
import type { BranchCreate, BranchUpdate } from '@/lib/contracts/schemas';
import { coordsFrom, inBangladesh, isShortMapsLink } from '@/lib/domain/maps';
import { fromTime, hour12, toTime } from '@/lib/hours';
import { useI18n, type Text } from '@/lib/i18n';

/** A closing time of exactly midnight is stored as 24:00 (1440); the time box and the 12-hour text both want 0. */
const clockMinute = (minute: number) => minute % 1440;

type Draft = { nameBn: string; nameEn: string; addressBn: string; addressEn: string; lat: string; lng: string; open: string; close: string };
const EMPTY: Draft = { nameBn: '', nameEn: '', addressBn: '', addressEn: '', lat: '', lng: '', open: '11:00', close: '23:00' };
const draftOf = (b: AdminBranchView): Draft => ({
  nameBn: b.name.bn,
  nameEn: b.name.en,
  addressBn: b.address.bn,
  addressEn: b.address.en,
  lat: String(b.lat),
  lng: String(b.lng),
  open: toTime(clockMinute(b.hours.open)),
  close: toTime(clockMinute(b.hours.close)),
});

/**
 * Adds an outlet, or edits one: names and addresses in both languages, the map pin (paste a Google Maps link or type the
 * coordinates) and opening hours. An edit sends only what changed, so the activity log names exactly that.
 */
function OutletForm({ branch, onDone }: { branch: AdminBranchView | null; onDone: (saved: Text | null) => void }) {
  const { tx, l } = useI18n();
  const { mutate } = useSWRConfig();
  const [d, setD] = useState<Draft>(branch ? draftOf(branch) : EMPTY);
  const [link, setLink] = useState('');
  const [problem, setProblem] = useState<Text | null>(null);
  const [failure, setFailure] = useState<unknown>(null);
  const [saving, setSaving] = useState(false);
  const set = (key: keyof Draft) => (e: { target: { value: string } }) => {
    setD({ ...d, [key]: e.target.value });
    setProblem(null);
    setFailure(null);
  };

  const pasteLink = (value: string) => {
    setLink(value);
    setProblem(null);
    const c = coordsFrom(value);
    if (c) setD((prev) => ({ ...prev, lat: String(c.lat), lng: String(c.lng) }));
    else if (isShortMapsLink(value)) setProblem({ bn: 'ছোট লিংক থেকে অবস্থান পড়া যায় না। লিংকটি খুলে ব্রাউজারের পুরো ঠিকানা কপি করে দিন।', en: 'A short link hides the location. Open it and paste the full address from the browser bar.' });
  };

  const save = async () => {
    if (saving) return;
    const lat = Number(d.lat);
    const lng = Number(d.lng);
    const open = fromTime(d.open);
    const close = fromTime(d.close) || 1440;
    if (![d.nameBn, d.nameEn, d.addressBn, d.addressEn].every((v) => v.trim())) return setProblem({ bn: 'দুই ভাষাতেই নাম ও ঠিকানা লিখুন', en: 'Enter the name and address in both languages' });
    if (!d.lat.trim() || !d.lng.trim() || !Number.isFinite(lat) || !Number.isFinite(lng) || !inBangladesh(lat, lng)) return setProblem({ bn: 'ম্যাপের অবস্থান দিন: Google Maps লিংক পেস্ট করুন বা বাংলাদেশের অক্ষাংশ-দ্রাঘিমাংশ লিখুন', en: 'Add the map pin: paste a Google Maps link or type coordinates inside Bangladesh' });
    if (close <= open) return setProblem({ bn: 'বন্ধের সময় খোলার সময়ের পরে হতে হবে', en: 'Closing time must be after opening time' });

    const full: BranchCreate = { nameBn: d.nameBn.trim(), nameEn: d.nameEn.trim(), addressBn: d.addressBn.trim(), addressEn: d.addressEn.trim(), latitude: lat, longitude: lng, openMinute: open, closeMinute: close };
    setSaving(true);
    setFailure(null);
    try {
      if (!branch) {
        await api.post<BranchDto>(ADMIN_BRANCHES_KEY, full);
      } else {
        const was = { nameBn: branch.name.bn, nameEn: branch.name.en, addressBn: branch.address.bn, addressEn: branch.address.en, latitude: branch.lat, longitude: branch.lng, openMinute: branch.hours.open, closeMinute: branch.hours.close };
        const changed: BranchUpdate = {};
        for (const k of Object.keys(full) as (keyof BranchCreate)[]) if (full[k] !== was[k]) (changed as Record<string, unknown>)[k] = full[k];
        // Hours go together, as the server expects.
        if ('openMinute' in changed || 'closeMinute' in changed) Object.assign(changed, { openMinute: open, closeMinute: close });
        if (!Object.keys(changed).length) return onDone(null);
        await api.patch<BranchDto>(`${ADMIN_BRANCHES_KEY}/${branch.id}`, changed);
      }
      await Promise.all([mutate(ADMIN_BRANCHES_KEY), mutate('/api/branches')]);
      onDone({ bn: full.nameBn, en: full.nameEn });
    } catch (e) {
      setFailure(e);
    } finally {
      setSaving(false);
    }
  };

  const id = branch?.id ?? 'new';
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }} className="mb-3 flex flex-col gap-3.5 rounded-2xl bg-surface2 p-4">
      <h3 className="font-bold">{branch ? tx(`${branch.name.bn} এডিট করুন`, `Edit ${branch.name.en}`) : tx('নতুন আউটলেট', 'New outlet')}</h3>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(200px,1fr))] gap-3">
        <Field id={`nbn-${id}`} label={tx('নাম (বাংলা)', 'Name (Bangla)')}><input id={`nbn-${id}`} maxLength={60} value={d.nameBn} onChange={set('nameBn')} placeholder="উত্তরা সেক্টর ১৩" className={inputClass} /></Field>
        <Field id={`nen-${id}`} label={tx('নাম (ইংরেজি)', 'Name (English)')}><input id={`nen-${id}`} maxLength={60} value={d.nameEn} onChange={set('nameEn')} placeholder="Uttara Sector 13" className={inputClass} /></Field>
        <Field id={`abn-${id}`} label={tx('ঠিকানা (বাংলা)', 'Address (Bangla)')}><input id={`abn-${id}`} maxLength={160} value={d.addressBn} onChange={set('addressBn')} className={inputClass} /></Field>
        <Field id={`aen-${id}`} label={tx('ঠিকানা (ইংরেজি)', 'Address (English)')}><input id={`aen-${id}`} maxLength={160} value={d.addressEn} onChange={set('addressEn')} className={inputClass} /></Field>
      </div>
      <Field
        id={`map-${id}`}
        label={tx('Google Maps লিংক', 'Google Maps link')}
        hint={tx('Google Maps-এ আউটলেটটি খুলে ব্রাউজারের ঠিকানা পেস্ট করুন। অবস্থান নিজে থেকে বসে যাবে।', 'Open the outlet on Google Maps and paste the address from the browser bar. The pin fills in by itself.')}
      >
        <input id={`map-${id}`} value={link} onChange={(e) => pasteLink(e.target.value)} placeholder="https://www.google.com/maps/place/…" className={inputClass} />
      </Field>
      <div className="flex flex-wrap items-end gap-3">
        <Field id={`lat-${id}`} label={tx('অক্ষাংশ', 'Latitude')}><input id={`lat-${id}`} inputMode="decimal" value={d.lat} onChange={set('lat')} placeholder="23.80662" className={`${inputClass} w-[150px]`} /></Field>
        <Field id={`lng-${id}`} label={tx('দ্রাঘিমাংশ', 'Longitude')}><input id={`lng-${id}`} inputMode="decimal" value={d.lng} onChange={set('lng')} placeholder="90.37198" className={`${inputClass} w-[150px]`} /></Field>
        {d.lat && d.lng && inBangladesh(Number(d.lat), Number(d.lng)) && (
          <a href={`https://www.google.com/maps?q=${Number(d.lat)},${Number(d.lng)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-bold underline underline-offset-4">
            <MapPin size={16} aria-hidden="true" />{tx('ম্যাপে দেখুন', 'Check on the map')}
          </a>
        )}
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <Field id={`open-${id}`} label={tx('খোলে', 'Opens')}><input id={`open-${id}`} type="time" required value={d.open} onChange={set('open')} className={`${inputClass} w-[140px]`} /></Field>
        <Field id={`close-${id}`} label={tx('বন্ধ হয়', 'Closes')}><input id={`close-${id}`} type="time" required value={d.close} onChange={set('close')} className={`${inputClass} w-[140px]`} /></Field>
      </div>
      {problem && <p role="alert" className="text-[13px] font-semibold text-danger">{l(problem)}</p>}
      {failure != null && <LoadError error={failure} />}
      <div className="flex flex-wrap gap-2.5">
        <Button type="submit" size="sm" disabled={saving}>{saving ? tx('সেভ হচ্ছে…', 'Saving…') : branch ? tx('সেভ করুন', 'Save changes') : tx('আউটলেট যোগ করুন', 'Add outlet')}</Button>
        <Button type="button" variant="secondary" size="sm" onClick={() => onDone(null)} disabled={saving}>{tx('বাতিল', 'Cancel')}</Button>
      </div>
    </form>
  );
}

function Outlets() {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const canEdit = can('outlets.manage');
  const { branches, error, loading, reload } = useAdminBranches();
  /** '' = no form, 'new' = adding, otherwise the id of the outlet being edited. */
  const [open, setOpen] = useState('');
  const [saved, setSaved] = useState<Text | null>(null);
  const done = (name: Text | null) => {
    setOpen('');
    if (name) setSaved(name);
  };

  return (
    <Card>
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold">{tx(`আউটলেট (${n(branches.length)})`, `Outlets (${branches.length})`)}</h2>
        {canEdit && open !== 'new' && (
          <Button variant="secondary" size="sm" onClick={() => { setOpen('new'); setSaved(null); }}>
            <Plus size={16} strokeWidth={2.4} aria-hidden="true" />{tx('আউটলেট যোগ', 'Add outlet')}
          </Button>
        )}
      </div>
      {!canEdit && <p className="mb-2 text-[13px] text-muted">{tx('আউটলেট যোগ বা এডিট শুধু মালিক করতে পারেন।', 'Only the owner can add or edit outlets.')}</p>}
      {saved && <Notice>{tx(`${saved.bn} সেভ হয়েছে। গ্রাহকরা এক মিনিটের মধ্যে আউটলেট পেজে দেখবেন।`, `${saved.en} saved. Customers see it on the Outlets page within a minute.`)}</Notice>}
      {canEdit && open === 'new' && <OutletForm branch={null} onDone={done} />}
      {error && !branches.length ? (
        <LoadError error={error} onRetry={reload} className="mt-2" />
      ) : loading ? (
        <ul aria-busy="true" role="status">
          <li className="sr-only">{tx('লোড হচ্ছে…', 'Loading…')}</li>
          {[0, 1, 2, 3].map((i) => (
            <li key={i} className="flex min-h-16 items-center gap-3 border-t border-line py-3">
              <Skeleton className="size-[38px] shrink-0 rounded-[13px]" />
              <div className="flex flex-1 flex-col gap-1.5"><Skeleton className="h-4 w-40 max-w-full" /><Skeleton className="h-3 w-56 max-w-full" /></div>
            </li>
          ))}
        </ul>
      ) : (
        <ul>
          {branches.map((b) => (
            <li key={b.id} className="border-t border-line">
              <div className="flex min-h-16 items-center gap-3">
                <span className="flex size-[38px] shrink-0 items-center justify-center rounded-[13px] text-navy" style={{ background: b.chip }}><Store size={18} aria-hidden="true" /></span>
                <span className="min-w-0 flex-1 py-2">
                  <span className="block font-bold">{l(b.name)}</span>
                  <span className="block text-[13px] text-muted">{l(b.address)}</span>
                  <span className="flex items-center gap-1 text-[13px] text-muted"><Clock size={13} aria-hidden="true" />{n(hour12(clockMinute(b.hours.open)))} – {n(hour12(clockMinute(b.hours.close)))}</span>
                  <span className="block text-[13px] text-muted">
                    {b.staff
                      ? tx(`${n(b.staff)} জন স্টাফ · ${n(b.customers)} জন গ্রাহক যোগ দিয়েছেন`, `${n(b.staff)} staff · ${n(b.customers)} customers joined here`)
                      : tx(`স্টাফ নেই · ${n(b.customers)} জন গ্রাহক যোগ দিয়েছেন`, `No staff · ${n(b.customers)} customers joined here`)}
                  </span>
                </span>
                {b.main && <Badge>{tx('প্রধান', 'Main')}</Badge>}
                {!b.active && <Badge tone="danger">{tx('স্থায়ীভাবে বন্ধ', 'Closed for good')}</Badge>}
                {canEdit && (
                  <button
                    type="button"
                    onClick={() => { setOpen(open === b.id ? '' : b.id); setSaved(null); }}
                    aria-expanded={open === b.id}
                    aria-label={tx(`${b.name.bn} এডিট করুন`, `Edit ${b.name.en}`)}
                    className="flex size-10 shrink-0 items-center justify-center rounded-xl text-muted hover:bg-surface2"
                  >
                    <Pencil size={18} aria-hidden="true" />
                  </button>
                )}
              </div>
              {canEdit && open === b.id && <OutletForm branch={b} onDone={done} />}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

export default function SettingsPage() {
  const { tx } = useI18n();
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
      <OwnerHeader title={tx('সেটিংস', 'Settings')} subtitle={tx('আউটলেট, কাউন্টার QR ও নিরাপত্তা', 'Outlets, counter QR and security')} />
      <div className="flex flex-wrap items-start gap-[18px]">
        <div className="flex min-w-0 flex-[3_1_420px] flex-col gap-[18px]">
          <Outlets />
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
            <h2 className="my-3 text-lg font-bold">{tx('নিরাপত্তা', 'Security')}</h2>
            <div className="flex min-h-16 items-center gap-3 border-t border-line py-2">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-xl text-navy" style={{ background: '#C5E47D' }}><Shield size={18} aria-hidden="true" /></span>
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{tx('দুই ধাপে লগইন', 'Two-step login')}</span>
                <span className="block text-[13px] text-muted">{tx('ম্যানেজার ও মালিককে PIN-এর পর SMS কোডও দিতে হয়। এটি বন্ধ করা যায় না।', 'Managers and owners enter a code after the PIN. It cannot be switched off.')}</span>
              </span>
              <Badge tone="brand">{tx('সবসময় চালু', 'Always on')}</Badge>
            </div>
            <div className="flex min-h-16 items-center gap-3 border-t border-line py-2">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{tx('আপনার PIN', 'Your PIN')}</span>
                <span className="block text-[13px] text-muted">{tx('বদলালে অন্য সব ডিভাইস থেকে লগআউট হবে।', 'Changing it signs you out on your other devices.')}</span>
              </span>
              <ChangePinButton />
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
    </>
  );
}
