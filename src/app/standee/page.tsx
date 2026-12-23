'use client';

import { Suspense, useEffect, useState } from 'react';
import Image from 'next/image';
import { useSearchParams } from 'next/navigation';
import { Printer } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { BrandPenguin } from '@/components/brand';
import { Button } from '@/components/ui';
import { useBranches } from '@/lib/api/branches';
import { useI18n } from '@/lib/i18n';

/**
 * The counter QR poster, A5 or A4, ready to print (Settings → Counter QR poster). The QR opens this app's sign-in, where a
 * customer gets their ChaJoy card in a minute. Both languages are on it, since the counter serves everyone. An outlet's
 * name can be printed at the foot. Not behind sign-in: there is nothing private on it.
 */
function Standee() {
  const { tx, l } = useI18n();
  const params = useSearchParams();
  const size = params.get('size') === 'a4' ? 'a4' : 'a5';
  const [outlet, setOutlet] = useState(params.get('outlet') ?? '');
  const [origin, setOrigin] = useState('');
  const { branches } = useBranches();
  useEffect(() => setOrigin(window.location.origin), []);
  const joinUrl = origin ? `${origin}/auth/login` : '';
  const at = branches.find((b) => b.id === outlet);

  return (
    <div className="min-h-dvh bg-surface2 py-6 print:bg-white print:p-0">
      {/* The page size the printer should use; the poster fills it. */}
      <style>{`@page { size: ${size.toUpperCase()}; margin: 0; } @media print { html, body { background: #fff !important; } }`}</style>

      <div className="mx-auto mb-5 flex max-w-[640px] flex-wrap items-end gap-3 px-4 print:hidden">
        <label className="flex flex-col gap-1.5 text-sm font-bold">
          {tx('আউটলেট (ঐচ্ছিক)', 'Outlet (optional)')}
          <select value={outlet} onChange={(e) => setOutlet(e.target.value)} className="h-11 rounded-xl border-[1.5px] border-line2 bg-surface px-3 text-base font-normal">
            <option value="">{tx('কোনোটি নয়', 'None')}</option>
            {branches.map((b) => <option key={b.id} value={b.id}>{l(b.name)}</option>)}
          </select>
        </label>
        <Button onClick={() => window.print()} disabled={!joinUrl}><Printer size={18} aria-hidden="true" />{tx(`প্রিন্ট / PDF (${size.toUpperCase()})`, `Print / PDF (${size.toUpperCase()})`)}</Button>
        <p className="basis-full text-[13px] text-muted">{tx('প্রিন্ট উইন্ডোতে "PDF হিসেবে সেভ" বেছে নিলে PDF ফাইল পাবেন।', 'Choose "Save as PDF" in the print window to get a PDF file.')}</p>
      </div>

      <article
        className="mx-auto flex flex-col items-center justify-between overflow-hidden bg-[#97C334] text-center text-[#171717] shadow-[0_20px_40px_rgba(23,23,23,0.2)] print:shadow-none"
        style={size === 'a4' ? { width: '210mm', height: '297mm', padding: '18mm' } : { width: '148mm', height: '210mm', padding: '12mm' }}
      >
        <div className="flex w-full items-center justify-center rounded-[6mm] bg-white py-[4mm]">
          {/* Always the black-lettered logo: the poster is printed on white whatever theme the screen uses. */}
          <Image src="/brand/chajoy-logo-ink.png" alt="ChaJoy" width={541} height={160} priority style={{ height: size === 'a4' ? '16mm' : '12mm', width: 'auto' }} />
        </div>

        <div>
          <p className="font-display font-extrabold leading-tight" style={{ fontSize: size === 'a4' ? '15mm' : '10.5mm' }}>স্ট্যাম্প জমান, ফ্রি ট্রিট নিন</p>
          <p className="mt-[2mm] font-display font-bold" style={{ fontSize: size === 'a4' ? '8mm' : '5.6mm' }}>Collect stamps, get free treats</p>
        </div>

        <div className="relative flex items-end gap-[4mm]">
          <BrandPenguin priority size={size === 'a4' ? 260 : 180} className="-mb-[2mm] h-auto" />
          <div className="rounded-[6mm] border-[2.5mm] border-[#F5D900] bg-white p-[4mm]">
            {joinUrl ? <QRCodeSVG value={joinUrl} size={size === 'a4' ? 360 : 250} level="M" fgColor="#171717" bgColor="#FFFFFF" style={{ width: size === 'a4' ? '80mm' : '56mm', height: 'auto' }} /> : <div style={{ width: size === 'a4' ? '80mm' : '56mm', aspectRatio: '1' }} />}
          </div>
        </div>

        <ol className="grid w-full grid-cols-3 gap-[3mm] font-semibold" style={{ fontSize: size === 'a4' ? '4.6mm' : '3.3mm' }}>
          {[
            ['ক্যামেরা দিয়ে QR স্ক্যান করুন', 'Scan the QR with your camera'],
            ['মোবাইল নম্বর দিয়ে কার্ড খুলুন', 'Open your card with your number'],
            ['প্রতি কেনাকাটায় QR দেখান', 'Show your QR when you buy'],
          ].map(([bn, en], i) => (
            <li key={en} className="flex flex-col items-center gap-[1.5mm] rounded-[4mm] bg-white/85 p-[3mm]">
              <span className="flex size-[9mm] items-center justify-center rounded-full bg-[#171717] font-display font-extrabold text-[#F5D900]" style={{ fontSize: size === 'a4' ? '5mm' : '4mm' }}>{i + 1}</span>
              <span>{bn}</span>
              <span className="font-medium opacity-80">{en}</span>
            </li>
          ))}
        </ol>

        <p className="font-bold" style={{ fontSize: size === 'a4' ? '5mm' : '3.6mm' }}>
          {at ? `${at.name.bn} · ${at.name.en}` : 'চা জয় · ChaJoy Ice Cream and Tea'}
          {joinUrl && <span className="block font-medium opacity-75" style={{ fontSize: size === 'a4' ? '3.6mm' : '2.8mm' }}>{joinUrl.replace(/^https?:\/\//, '')}</span>}
        </p>
      </article>
    </div>
  );
}

export default function StandeePage() {
  return (
    <Suspense>
      <Standee />
    </Suspense>
  );
}
