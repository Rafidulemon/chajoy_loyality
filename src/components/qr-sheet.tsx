'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { QrCode, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import { Button } from './ui';
import { BrandIcon } from './brand';
import { useProgram } from '@/lib/api/program';
import { useI18n } from '@/lib/i18n';
import { cn } from '@/lib/cn';
import { useCardView, useMemberQr, useWallet } from '@/lib/wallet';

/**
 * The member QR on a full white screen, for the counter: one tap from the card, big enough to scan at arm's length.
 * It stays white in dark mode on purpose (a scanner reads dark on white best), and it closes by itself when the
 * stamp lands, so the customer sees the stamp pressed onto the card.
 */
export function QrSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx, n } = useI18n();
  const { me, memberCode } = useWallet();
  const { collected } = useCardView();
  const shop = useProgram();
  const qr = useMemberQr();
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    // Keep the screen on while the cashier scans, where the browser allows it.
    let lock: WakeLockSentinel | null = null;
    let closed = false;
    navigator.wakeLock
      ?.request('screen')
      .then((l) => {
        if (closed) void l.release();
        else lock = l;
      })
      .catch(() => {});
    return () => {
      closed = true;
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
      lock?.release().catch(() => {});
      before?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;
  const total = shop.total;
  const have = Math.min(collected, total);

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-sheet-title"
      className="fixed inset-0 z-[60] flex flex-col items-center overflow-y-auto bg-white px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] text-[#171717]"
    >
      <div className="flex w-full max-w-md items-center justify-between">
        <BrandIcon size={44} className="rounded-full" />
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={tx('বন্ধ করুন', 'Close')}
          className="flex size-12 items-center justify-center rounded-full bg-[#EEF5DF] text-[#171717] hover:bg-[#DFE9C8]"
        >
          <X size={24} aria-hidden="true" />
        </button>
      </div>

      <div className="my-auto flex w-full max-w-md flex-col items-center gap-5 py-6 text-center">
        <div>
          <h2 id="qr-sheet-title" className="font-display text-[26px] font-bold leading-tight">
            {tx('কাউন্টারে এই QR দেখান', 'Show this at the counter')}
          </h2>
          <p className="mt-1 text-[15px] text-[#4E6170]">{tx('ক্যাশিয়ার স্ক্যান করলেই স্ট্যাম্প যোগ হবে', 'The cashier scans it and your stamp is added')}</p>
        </div>

        <div className="w-[min(72vw,300px)] rounded-[28px] border-[6px] border-[#F5D900] bg-white p-3.5 shadow-[0_10px_30px_rgba(23,23,23,0.12)]">
          {qr ? (
            <QRCodeSVG value={qr} size={300} fgColor="#171717" bgColor="#FFFFFF" level="M" title={tx('আমার QR কোড', 'My QR code')} style={{ width: '100%', height: 'auto' }} />
          ) : (
            <div role="status" aria-label={tx('QR কোড তৈরি হচ্ছে', 'Preparing your QR code')} className="aspect-square w-full animate-pulse rounded-xl bg-[#EEF5DF]" />
          )}
        </div>

        <div>
          {me?.name && <p className="text-lg font-bold">{me.name}</p>}
          <p className="font-mono text-[15px] font-bold tracking-[0.16em] text-[#4E6170]">{memberCode}</p>
        </div>

        <p className="rounded-full bg-[#EAF4CF] px-4 py-1.5 text-[15px] font-extrabold text-[#3F5C06]">
          {tx(`${n(have)}/${n(total)} স্ট্যাম্প জমেছে`, `${have} of ${total} stamps collected`)}
        </p>
        <p className="max-w-[280px] text-[13px] text-[#4E6170]">{tx('নিরাপত্তার জন্য এই QR প্রতি মিনিটে নতুন হয়। স্ক্রিনশট কাজ করবে না।', 'For your safety this QR renews every minute, so a screenshot will not work.')}</p>
      </div>
    </div>,
    document.body,
  );
}

/** The big "Show QR" button that opens the QR sheet. Closes the sheet when a new stamp lands. */
export function ShowQrButton({ className }: { className?: string }) {
  const { tx } = useI18n();
  const { pulse } = useWallet();
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const seen = useRef(pulse?.at);

  useEffect(() => {
    if (pulse?.at && pulse.at !== seen.current) {
      seen.current = pulse.at;
      setOpen(false);
    }
  }, [pulse]);

  return (
    <>
      <Button size="lg" className={cn('w-full', className)} onClick={() => setOpen(true)} aria-haspopup="dialog">
        <QrCode size={22} aria-hidden="true" />
        {tx('স্ট্যাম্প নিতে QR দেখান', 'Show QR to get a stamp')}
      </Button>
      <QrSheet open={open} onClose={close} />
    </>
  );
}
