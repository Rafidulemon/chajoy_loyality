'use client';

import { useEffect, useRef, useState } from 'react';
import { Gift, ImagePlus, Pencil, Plus, Trash2, X } from 'lucide-react';
import { OwnerHeader } from '@/components/owner-header';
import { PosterAd } from '@/components/poster-ad';
import { Badge, Button, Card, Field, Notice, Stepper, Switch, inputClass } from '@/components/ui';
import { ALERT_CLASS, issueFields } from '@/lib/api/admin-config';
import { useCan } from '@/lib/api/admin-customers';
import { GAME_KEYS, shrinkPoster, useAdminAds, useAdminGame } from '@/lib/api/admin-game';
import { api } from '@/lib/api/client';
import { errorText } from '@/lib/api/messages';
import type { AdminAdDto, AdminGameDto } from '@/lib/contracts/game';
import type { AdSave } from '@/lib/contracts/schemas';
import { GAME_LIMITS, type GameSettings } from '@/lib/domain/game';
import { useI18n, type Text } from '@/lib/i18n';
import { cn } from '@/lib/cn';

const t = (bn: string, en: string): Text => ({ bn, en });

/** Colours behind the poster (and of the designed card when there is no picture): the brand palette. */
const COLORS = [
  { bg: '#F5D900', fg: '#171717', label: t('হলুদ', 'Yellow') },
  { bg: '#97C334', fg: '#171717', label: t('লাইম', 'Lime') },
  { bg: '#171717', fg: '#F5D900', label: t('কালো', 'Black') },
  { bg: '#FF8A9A', fg: '#171717', label: t('গোলাপি', 'Rose') },
  { bg: '#FFFFFF', fg: '#171717', label: t('সাদা', 'White') },
];

const FIELDS: Record<string, Text> = {
  title: t('শিরোনাম', 'Headline'),
  body: t('লেখা', 'Text'),
  durationSec: t('দেখার সময়', 'Seconds to watch'),
  runDays: t('কতদিন চলবে', 'Runs for'),
  image: t('পোস্টার', 'Poster'),
  coinTarget: t('রিওয়ার্ডের কয়েন', 'Coins for the reward'),
  adBonus: t('বিজ্ঞাপনের বোনাস', 'Ad bonus'),
  missPenalty: t('মিসের জরিমানা', 'Missed-outlet penalty'),
  dailyCoinCap: t('দিনের সীমা', 'Daily limit'),
  rewardEn: t('রিওয়ার্ড', 'Reward'),
  rewardBn: t('রিওয়ার্ড', 'Reward'),
  rewardValidDays: t('রিওয়ার্ডের মেয়াদ', 'Reward valid for'),
};

function failure(e: unknown): Text {
  const base = errorText(e);
  const names = [...new Set(issueFields(e).flatMap((f) => (FIELDS[f] ? [FIELDS[f]] : [])))];
  return names.length ? t(`${base.bn} (${names.map((x) => x.bn).join(', ')})`, `${base.en} (${names.map((x) => x.en).join(', ')})`) : base;
}

type Draft = {
  id: string | null;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  durationSec: number;
  active: boolean;
  /** null runs until paused. */
  runDays: number | null;
  color: number;
  /** What the preview shows: the saved poster's address, or a new picture's data URL. */
  imageUrl: string | null;
  /** undefined keeps the saved poster, null removes it, a data URL replaces it. */
  image: string | null | undefined;
};

const blank = (): Draft => ({ id: null, titleEn: '', titleBn: '', bodyEn: '', bodyBn: '', durationSec: 5, active: true, runDays: null, color: 0, imageUrl: null, image: undefined });

function toDraft(a: AdminAdDto): Draft {
  const color = COLORS.findIndex((c) => c.bg.toLowerCase() === a.bg.toLowerCase());
  const left = a.endsAt ? Math.ceil((Date.parse(a.endsAt) - Date.now()) / 86_400_000) : null;
  return {
    id: a.id,
    titleEn: a.title.en,
    titleBn: a.title.bn,
    bodyEn: a.body.en,
    bodyBn: a.body.bn,
    durationSec: a.durationSec,
    active: a.active,
    runDays: left === null ? null : Math.min(365, Math.max(1, left)),
    color: Math.max(0, color),
    imageUrl: a.imageUrl,
    image: undefined,
  };
}

/** Bangla is optional in the form: the English text stands in for it. */
const both = (bn: string, en: string): Text => ({ bn: bn.trim() || en.trim(), en: en.trim() });

function toBody(d: Draft): AdSave {
  const color = COLORS[d.color];
  return {
    title: both(d.titleBn, d.titleEn),
    body: d.bodyEn.trim() ? both(d.bodyBn, d.bodyEn) : { bn: '', en: '' },
    bg: color.bg,
    fg: color.fg,
    durationSec: d.durationSec,
    active: d.active,
    runDays: d.runDays,
    ...(d.image === undefined ? {} : { image: d.image }),
  };
}

export default function GameAdminPage() {
  const { tx, l, n } = useI18n();
  const can = useCan();
  const isOwner = can('game.manage');
  const ads = useAdminAds();
  const game = useAdminGame();
  const rows = ads.data ?? [];

  const [draft, setDraft] = useState<Draft | null>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('add')) setDraft(blank());
  }, []);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<Text | null>(null);
  const [listError, setListError] = useState<Text | null>(null);
  const [saved, setSaved] = useState<Text | null>(null);
  const [confirmDelete, setConfirmDelete] = useState('');
  const [busy, setBusy] = useState<string[]>([]);
  const [shrinking, setShrinking] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => {
    setDraft((d) => (d ? { ...d, [key]: value } : d));
    setFormError(null);
  };

  const pickPoster = async (file: File | undefined) => {
    if (!file) return;
    setShrinking(true);
    setFormError(null);
    try {
      const { dataUrl } = await shrinkPoster(file);
      setDraft((d) => (d ? { ...d, image: dataUrl, imageUrl: dataUrl } : d));
    } catch {
      setFormError(t('ছবিটি খোলা গেল না। অন্য একটি ছবি (JPG, PNG বা WebP) বেছে নিন।', 'That picture could not be opened. Choose another (JPG, PNG or WebP).'));
    } finally {
      setShrinking(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const save = async () => {
    if (!draft || saving || shrinking) return;
    if (draft.titleEn.trim().length < 2) return setFormError(t('ইংরেজি শিরোনাম লিখুন', 'Enter an English headline'));
    const id = draft.id;
    setSaving(true);
    setFormError(null);
    try {
      const ad = id ? await api.put<AdminAdDto>(GAME_KEYS.ad(id), toBody(draft)) : await api.post<AdminAdDto>(GAME_KEYS.ads, toBody(draft));
      void ads.mutate((current) => (id ? (current ?? []).map((a) => (a.id === ad.id ? ad : a)) : [ad, ...(current ?? [])]));
      setSaved(ad.title);
      setDraft(null);
    } catch (e) {
      setFormError(failure(e));
    } finally {
      setSaving(false);
    }
  };

  /** Pause or resume: saves the ad as it is with the switch changed. */
  const setActive = async (a: AdminAdDto, active: boolean) => {
    if (busy.includes(a.id)) return;
    setBusy((b) => [...b, a.id]);
    setListError(null);
    try {
      const updated = await api.put<AdminAdDto>(GAME_KEYS.ad(a.id), { ...toBody(toDraft(a)), active });
      void ads.mutate((current) => (current ?? []).map((x) => (x.id === updated.id ? updated : x)));
    } catch (e) {
      setListError(errorText(e));
    } finally {
      setBusy((b) => b.filter((id) => id !== a.id));
    }
  };

  const remove = async (a: AdminAdDto) => {
    setBusy((b) => [...b, a.id]);
    setListError(null);
    try {
      await api.del(GAME_KEYS.ad(a.id));
      void ads.mutate((current) => (current ?? []).filter((x) => x.id !== a.id));
      if (draft?.id === a.id) setDraft(null);
    } catch (e) {
      setListError(errorText(e));
    } finally {
      setConfirmDelete('');
      setBusy((b) => b.filter((id) => id !== a.id));
    }
  };

  const s = game.data?.stats;
  const tiles = [
    { label: tx('এই সপ্তাহে খেলেছেন', 'Played this week'), value: s ? n(s.playersWeek) : '—', note: s ? tx(`আজ ${n(s.runsToday)}টি রান`, `${n(s.runsToday)} runs today`) : '' },
    { label: tx('বিজ্ঞাপন দেখা হয়েছে', 'Ads watched'), value: s ? n(s.adWatchedWeek) : '—', note: s ? tx(`এই সপ্তাহে ${n(s.adViewsWeek)} বার দেখানো হয়েছে`, `of ${n(s.adViewsWeek)} shown this week`) : '' },
    { label: tx('কয়েন অর্জিত', 'Coins earned'), value: s ? n(s.coinsWeek) : '—', note: tx('এই সপ্তাহে', 'this week') },
    { label: tx('রিওয়ার্ড নেওয়া হয়েছে', 'Rewards claimed'), value: s ? n(s.rewardsClaimed) : '—', note: s ? tx(`${n(s.readyToClaim)} জনের যথেষ্ট কয়েন আছে`, `${n(s.readyToClaim)} have enough coins now`) : '' },
  ];
  const liveCount = rows.filter((a) => a.live).length;

  return (
    <>
      <OwnerHeader
        title={tx('গেম ও বিজ্ঞাপন', 'Game & ads')}
        subtitle={tx('গ্রাহক অ্যাপের পেঙ্গুইন রান: আউটলেটের ভেতরে পোস্টার বিজ্ঞাপন, কয়েন আর রিওয়ার্ড', 'Penguin Run in the customer app: poster ads inside outlets, coins and the reward')}
        actions={<Button size="sm" disabled={saving} onClick={() => { setDraft(blank()); setSaved(null); setFormError(null); }}><Plus size={18} strokeWidth={2.4} aria-hidden="true" />{tx('নতুন পোস্টার', 'New poster ad')}</Button>}
      />
      {saved && <Notice>{tx(`“${saved.bn}” সেভ হয়েছে। চালু থাকলে পরের আউটলেটেই দেখাবে।`, `“${saved.en}” saved. If it is on, it shows in the very next outlet.`)}</Notice>}
      {listError && <p role="alert" className={ALERT_CLASS}>{l(listError)}</p>}
      {!ads.isLoading && liveCount === 0 && (
        <Notice tone="warn">{tx('কোনো পোস্টার চালু নেই, তাই গেমে এখন আউটলেট আসবে না। একটি পোস্টার যোগ করুন বা চালু করুন।', 'No poster is on, so no outlets appear in the game right now. Add or switch on a poster.')}</Notice>
      )}

      <section aria-label={tx('গেমের পরিসংখ্যান', 'Game figures')} className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {tiles.map((x) => (
          <div key={x.label} className="rounded-card border border-line bg-surface p-4">
            <p className="text-[13.5px] font-semibold text-muted">{x.label}</p>
            <p className="mt-1.5 font-display text-[28px] font-bold leading-none">{x.value}</p>
            <p className="mt-1.5 text-[12.5px] text-muted">{x.note}</p>
          </div>
        ))}
      </section>

      <div className="flex flex-wrap items-start gap-[18px]">
        <Card className="min-w-0 flex-[3_1_420px] p-0">
          <h2 className="border-b border-line px-4 py-3.5 text-lg font-bold">{tx('পোস্টার বিজ্ঞাপন', 'Poster ads')}</h2>
          {ads.isLoading ? (
            <p role="status" className="p-8 text-center text-muted">{tx('লোড হচ্ছে…', 'Loading…')}</p>
          ) : ads.error && !rows.length ? (
            <div className="flex flex-col items-center gap-3 p-8 text-center">
              <p role="alert" className="font-bold text-danger">{l(errorText(ads.error))}</p>
              <Button variant="secondary" size="sm" onClick={() => void ads.mutate()}>{tx('আবার চেষ্টা করুন', 'Try again')}</Button>
            </div>
          ) : !rows.length ? (
            <p className="p-8 text-center text-muted">{tx('এখনো কোনো পোস্টার নেই। “নতুন পোস্টার” চাপুন।', 'No poster ads yet. Press “New poster ad”.')}</p>
          ) : (
            <ul>
              {rows.map((a) => {
                const ended = a.active && !a.live;
                return (
                  <li key={a.id} className="flex flex-wrap items-center gap-3 border-t border-line px-4 py-3.5 first:border-t-0">
                    <div className="w-14 shrink-0"><PosterAd ad={a} className="rounded-lg" /></div>
                    <span className="min-w-0 flex-[1_1_200px]">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className={cn('break-words font-bold', !a.live && 'text-muted')}>{l(a.title)}</span>
                        <Badge tone={a.live ? 'ok' : ended ? 'warn' : 'info'}>{a.live ? tx('চালু', 'Live') : ended ? tx('শেষ', 'Ended') : tx('বন্ধ', 'Paused')}</Badge>
                      </span>
                      <span className="block text-[13px] text-muted">
                        {tx(`${n(a.durationSec)} সেকেন্ড`, `${a.durationSec} s`)}
                        {' · '}
                        {tx(`${n(a.views)} বার দেখানো, ${n(a.watched)} বার পুরো দেখা`, `shown ${n(a.views)} · watched ${n(a.watched)}`)}
                        {a.endsAt && !ended && ` · ${tx(`${n(Math.max(0, Math.ceil((Date.parse(a.endsAt) - Date.now()) / 86_400_000)))} দিন বাকি`, `ends in ${Math.max(0, Math.ceil((Date.parse(a.endsAt) - Date.now()) / 86_400_000))} days`)}`}
                      </span>
                    </span>
                    <fieldset disabled={busy.includes(a.id)} className="m-0 flex items-center gap-2 border-0 p-0 [&_button:disabled]:opacity-60">
                      <Switch checked={a.active} onChange={(on) => void setActive(a, on)} label={tx(`${a.title.bn} চালু রাখুন`, `Keep ${a.title.en} on`)} />
                    </fieldset>
                    <span className="flex basis-full flex-wrap gap-2 sm:basis-auto">
                      <Button variant="secondary" size="sm" disabled={saving} onClick={() => { setDraft(toDraft(a)); setSaved(null); setFormError(null); }}>
                        <Pencil size={16} aria-hidden="true" />{tx('এডিট', 'Edit')}
                      </Button>
                      {confirmDelete === a.id ? (
                        <>
                          <Button variant="danger" size="sm" disabled={busy.includes(a.id)} onClick={() => void remove(a)}>{tx('হ্যাঁ, মুছুন', 'Yes, delete')}</Button>
                          <Button variant="ghost" size="sm" onClick={() => setConfirmDelete('')}>{tx('না', 'No')}</Button>
                        </>
                      ) : (
                        <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(a.id)} aria-label={tx(`${a.title.bn} মুছুন`, `Delete ${a.title.en}`)}>
                          <Trash2 size={16} aria-hidden="true" />
                        </Button>
                      )}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="flex min-w-0 flex-[2_1_320px] flex-col gap-[18px]">
          {draft && (
            <Card className="flex flex-col gap-4 border-2 border-brand">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-bold">{draft.id ? tx('পোস্টার এডিট', 'Edit poster ad') : tx('নতুন পোস্টার বিজ্ঞাপন', 'New poster ad')}</h2>
                <button type="button" onClick={() => setDraft(null)} disabled={saving} aria-label={tx('বাতিল', 'Cancel')} className="flex size-11 items-center justify-center rounded-full bg-surface2 disabled:opacity-60"><X size={20} aria-hidden="true" /></button>
              </div>

              <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
                <div className="flex flex-wrap items-start gap-4">
                  <div className="w-[150px] shrink-0">
                    <PosterAd
                      ad={{ title: both(draft.titleBn, draft.titleEn || tx('শিরোনাম', 'Headline')), body: both(draft.bodyBn, draft.bodyEn), bg: COLORS[draft.color].bg, fg: COLORS[draft.color].fg, imageUrl: draft.imageUrl }}
                      className="border border-line"
                    />
                  </div>
                  <div className="flex min-w-[160px] flex-1 flex-col gap-2.5">
                    <p className="text-sm font-bold">{tx('পোস্টার', 'Poster')}</p>
                    <p className="text-[13px] text-muted">{tx('লম্বা (পোর্ট্রেট) ছবি সবচেয়ে ভালো দেখায়, যেমন ১০৮০ × ১৯২০। বড় ছবি নিজে থেকেই ছোট করা হয়।', 'A tall (portrait) picture fits best, like 1080 × 1920. Large pictures are made smaller for you.')}</p>
                    <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" id="ad-file" onChange={(e) => void pickPoster(e.target.files?.[0])} />
                    <Button variant="secondary" size="sm" disabled={shrinking} onClick={() => fileRef.current?.click()}>
                      <ImagePlus size={17} aria-hidden="true" />
                      {shrinking ? tx('তৈরি হচ্ছে…', 'Preparing…') : draft.imageUrl ? tx('অন্য ছবি বেছে নিন', 'Choose another picture') : tx('পোস্টার বেছে নিন', 'Choose a poster')}
                    </Button>
                    {draft.imageUrl && (
                      <Button variant="ghost" size="sm" onClick={() => setDraft((d) => (d ? { ...d, image: null, imageUrl: null } : d))}>{tx('ছবি সরান', 'Remove picture')}</Button>
                    )}
                    {!draft.imageUrl && <p className="text-[12.5px] text-muted">{tx('ছবি না দিলে শিরোনাম আর লেখা দিয়ে একটি কার্ড দেখাবে।', 'Without a picture, a card with the headline and text is shown.')}</p>}
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-4">
                  <Field id="ad-title-en" label={tx('শিরোনাম (ইংরেজি)', 'Headline (English)')} hint={tx('স্ক্রিন রিডারও এটি পড়বে', 'Also read out by screen readers')}>
                    <input id="ad-title-en" maxLength={60} value={draft.titleEn} onChange={(e) => set('titleEn', e.target.value)} placeholder="Cool down with a scoop" className={inputClass} />
                  </Field>
                  <Field id="ad-title-bn" label={tx('শিরোনাম (বাংলা)', 'Headline (Bangla)')} hint={tx('ঐচ্ছিক', 'Optional')}>
                    <input id="ad-title-bn" maxLength={60} value={draft.titleBn} onChange={(e) => set('titleBn', e.target.value)} placeholder="এক স্কুপ আইসক্রিমে ঠান্ডা হোন" className={inputClass} />
                  </Field>
                  <Field id="ad-body-en" label={tx('লেখা (ইংরেজি)', 'Text (English)')} hint={tx('ঐচ্ছিক, ছবি না থাকলে দেখায়', 'Optional, shown when there is no picture')}>
                    <input id="ad-body-en" maxLength={200} value={draft.bodyEn} onChange={(e) => set('bodyEn', e.target.value)} className={inputClass} />
                  </Field>
                  <Field id="ad-body-bn" label={tx('লেখা (বাংলা)', 'Text (Bangla)')} hint={tx('ঐচ্ছিক', 'Optional')}>
                    <input id="ad-body-bn" maxLength={200} value={draft.bodyBn} onChange={(e) => set('bodyBn', e.target.value)} className={inputClass} />
                  </Field>
                </div>

                <Stepper
                  label={tx('কত সেকেন্ড দেখতে হবে', 'Seconds to watch')}
                  value={n(draft.durationSec)}
                  onDecrease={() => set('durationSec', Math.max(3, draft.durationSec - 1))}
                  onIncrease={() => set('durationSec', Math.min(30, draft.durationSec + 1))}
                  decreaseLabel={tx('কমান', 'Fewer')}
                  increaseLabel={tx('বাড়ান', 'More')}
                />

                <div className="flex flex-wrap items-end gap-4">
                  <label className="flex min-h-11 items-center gap-2.5 text-[15px] font-semibold">
                    <input type="checkbox" checked={draft.runDays === null} onChange={(e) => set('runDays', e.target.checked ? null : 14)} className="size-5 accent-[var(--brand)]" />
                    {tx('বন্ধ না করা পর্যন্ত চলবে', 'Runs until switched off')}
                  </label>
                  {draft.runDays !== null && (
                    <Field id="ad-days" label={tx('কতদিন চলবে', 'Runs for (days)')} hint={tx('সেভ করার সময় থেকে', 'From the moment you save')}>
                      <input id="ad-days" type="number" min={1} max={365} value={draft.runDays} onChange={(e) => set('runDays', Math.min(365, Math.max(1, Number(e.target.value) || 1)))} className={cn(inputClass, 'w-32')} />
                    </Field>
                  )}
                </div>

                <fieldset>
                  <legend className="mb-2 text-sm font-bold">{tx('পোস্টারের পেছনের রং', 'Colour behind the poster')}</legend>
                  <div className="flex flex-wrap gap-2.5">
                    {COLORS.map((c, i) => (
                      <button key={c.bg} type="button" aria-label={l(c.label)} aria-pressed={draft.color === i} onClick={() => set('color', i)} className={cn('size-11 rounded-full border-[3px] disabled:opacity-60', draft.color === i ? 'border-surface outline outline-2 outline-ink' : 'border-line')} style={{ background: c.bg }} />
                    ))}
                  </div>
                </fieldset>

                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] font-semibold">{tx('এখনই দেখান', 'Show it now')}</span>
                  <Switch checked={draft.active} onChange={(v) => set('active', v)} label={tx('এখনই দেখান', 'Show it now')} />
                </div>
              </fieldset>

              {formError && <p role="alert" className="text-[13px] font-semibold text-danger">{l(formError)}</p>}
              <div className="flex flex-wrap gap-2.5">
                <Button onClick={() => void save()} disabled={saving || shrinking} className="flex-[1_1_140px]">
                  {saving ? tx('সেভ হচ্ছে…', 'Saving…') : draft.id ? tx('সেভ করুন', 'Save poster ad') : tx('পোস্টার যোগ করুন', 'Add poster ad')}
                </Button>
                <Button variant="secondary" onClick={() => setDraft(null)} disabled={saving}>{tx('বাতিল', 'Cancel')}</Button>
              </div>
            </Card>
          )}

          <GameSettingsCard data={game.data} error={game.error} canEdit={isOwner} onSaved={(d) => void game.mutate(d, { revalidate: false })} />
        </div>
      </div>
    </>
  );
}

type NumberKey = 'coinTarget' | 'adBonus' | 'missPenalty' | 'dailyCoinCap' | 'rewardValidDays';

/** The reward and the rules. The owner edits them; a manager sees them. */
function GameSettingsCard({ data, error, canEdit, onSaved }: { data?: AdminGameDto; error?: unknown; canEdit: boolean; onSaved: (d: AdminGameDto) => void }) {
  const { tx, l, n } = useI18n();
  const [form, setForm] = useState<GameSettings | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: Text } | null>(null);
  useEffect(() => {
    if (data && !form) setForm(data.settings);
  }, [data, form]);

  if (!form) {
    return (
      <Card>
        {error ? <p role="alert" className="font-bold text-danger">{l(errorText(error))}</p> : <p role="status" className="text-muted">{tx('লোড হচ্ছে…', 'Loading…')}</p>}
      </Card>
    );
  }
  const set = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f));
    setMessage(null);
  };
  const num = (key: NumberKey, raw: string) => {
    // Anything up to the most can be typed; the least is applied on leaving the field, or no long number could be entered.
    set(key, Math.min(GAME_LIMITS[key].max, Math.max(0, Math.round(Number(raw) || 0))));
  };
  const settle = (f: GameSettings, key: NumberKey) => Math.max(GAME_LIMITS[key].min, f[key]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setMessage(null);
    try {
      // One language is enough: it stands in for the other. Both empty means no reward yet.
      const numbers = Object.fromEntries((['coinTarget', 'adBonus', 'missPenalty', 'dailyCoinCap', 'rewardValidDays'] as const).map((k) => [k, settle(form, k)]));
      const body = { ...form, ...numbers, rewardEn: form.rewardEn.trim() || form.rewardBn.trim(), rewardBn: form.rewardBn.trim() || form.rewardEn.trim() };
      const saved = await api.put<AdminGameDto>(GAME_KEYS.game, body);
      setForm(saved.settings);
      onSaved(saved);
      setMessage({ ok: true, text: t('সেভ হয়েছে। পরের রান আর রিওয়ার্ড নেওয়া থেকে প্রযোজ্য।', 'Saved. Applies from the next run and the next claim.') });
    } catch (e) {
      setMessage({ ok: false, text: failure(e) });
    } finally {
      setSaving(false);
    }
  };

  const numberField = (id: string, key: NumberKey, label: string, hint: string) => (
    <Field id={id} label={label} hint={hint}>
      <input id={id} type="number" inputMode="numeric" min={GAME_LIMITS[key].min} max={GAME_LIMITS[key].max} value={form[key] || (GAME_LIMITS[key].min > 0 ? '' : 0)} onChange={(e) => num(key, e.target.value)} onBlur={() => setForm((f) => (f ? { ...f, [key]: settle(f, key) } : f))} className={inputClass} />
    </Field>
  );

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{tx('গেম ও রিওয়ার্ড', 'Game & reward')}</h2>
        <Switch checked={form.enabled} onChange={(v) => set('enabled', v)} label={tx('গেম চালু', 'Game on')} disabled={!canEdit || saving} />
      </div>
      {!canEdit && <p className="text-[13px] text-muted">{tx('শুধু অ্যাডমিন এগুলো বদলাতে পারেন।', 'Only an admin can change these.')}</p>}
      <fieldset disabled={!canEdit || saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
        <section aria-labelledby="g-goal" className="flex flex-col gap-3 rounded-2xl bg-surface2 p-4">
          <h3 id="g-goal" className="flex items-center gap-2 font-bold"><Gift size={18} aria-hidden="true" className="text-brand-ink" />{tx('লক্ষ্য ও তার রিওয়ার্ড', 'The goal and its reward')}</h3>
          {/* Both languages, so changing one and forgetting the other is seen before saving. */}
          <div className="rounded-xl bg-surface px-3 py-2.5 text-[14px]">
            {form.rewardEn.trim() || form.rewardBn.trim() ? (
              <>
                <p>{tx(`${n(settle(form, 'coinTarget'))} কয়েন জমলে গ্রাহক পাবেন, ${n(settle(form, 'rewardValidDays'))} দিনের মধ্যে ব্যবহারের জন্য:`, `At ${n(settle(form, 'coinTarget'))} coins a customer gets this, to use within ${n(settle(form, 'rewardValidDays'))} days:`)}</p>
                <p className="mt-1 font-bold">{form.rewardEn.trim() || form.rewardBn.trim()}</p>
                <p lang="bn" className="font-bold">{form.rewardBn.trim() || form.rewardEn.trim()}</p>
              </>
            ) : (
              <p>{tx('রিওয়ার্ড লেখা নেই: গ্রাহকেরা কয়েন জমাতে পারবেন, কিন্তু কিছু নিতে পারবেন না।', 'No reward is set: customers can save coins, but there is nothing to claim.')}</p>
            )}
          </div>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
            {numberField('g-target', 'coinTarget', tx('লক্ষ্য (কয়েন)', 'Goal (coins)'), tx(`${n(form.coinTarget)} কয়েন`, `${n(form.coinTarget)} coins`))}
            {numberField('g-valid', 'rewardValidDays', tx('রিওয়ার্ডের মেয়াদ (দিন)', 'Reward valid for (days)'), tx('নেওয়ার দিন থেকে', 'from the day it is claimed'))}
            <Field id="g-reward-en" label={tx('রিওয়ার্ড (ইংরেজি)', 'Reward (English)')} hint={tx('অ্যাপ ইংরেজিতে থাকলে গ্রাহক এটি দেখবেন', 'What customers see with the app in English')}>
              <input id="g-reward-en" maxLength={80} value={form.rewardEn} onChange={(e) => set('rewardEn', e.target.value)} placeholder="A free scoop of ice cream" className={inputClass} />
            </Field>
            <Field id="g-reward-bn" label={tx('রিওয়ার্ড (বাংলা)', 'Reward (Bangla)')} hint={tx('অ্যাপ বাংলায় থাকলে এটি দেখবেন। খালি রাখলে ইংরেজিটাই দেখাবে।', 'What they see in Bangla. Leave it empty to use the English.')}>
              <input id="g-reward-bn" maxLength={80} value={form.rewardBn} onChange={(e) => set('rewardBn', e.target.value)} className={inputClass} />
            </Field>
          </div>
        </section>
        <section aria-labelledby="g-rules" className="flex flex-col gap-3">
          <h3 id="g-rules" className="font-bold">{tx('কয়েনের নিয়ম', 'Coin rules')}</h3>
          <div className="grid grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-4">
            {numberField('g-bonus', 'adBonus', tx('পোস্টার দেখার বোনাস', 'Bonus for watching a poster'), tx('কয়েন, পুরো সময় দেখলে', 'coins, when watched to the end'))}
            {numberField('g-miss', 'missPenalty', tx('আউটলেট মিস করলে কাটা যাবে', 'Taken for missing an outlet'), tx('কয়েন, ব্যালান্স ০-এর নিচে যায় না', 'coins, never below a 0 balance'))}
            {numberField('g-cap', 'dailyCoinCap', tx('দিনে রাস্তার কয়েনের সীমা', 'Road coins per day, at most'), tx('প্রতি গ্রাহক; ০ মানে কোনো সীমা নেই', 'per customer; 0 means no limit'))}
          </div>
        </section>
      </fieldset>
      {message && <p role={message.ok ? 'status' : 'alert'} className={cn('text-[13px] font-semibold', message.ok ? 'text-brand-ink' : 'text-danger')}>{l(message.text)}</p>}
      {canEdit && <Button onClick={() => void save()} disabled={saving}>{saving ? tx('সেভ হচ্ছে…', 'Saving…') : tx('সেভ করুন', 'Save game settings')}</Button>}
    </Card>
  );
}
