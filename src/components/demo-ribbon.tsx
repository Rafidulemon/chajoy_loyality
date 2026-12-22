'use client';

import { useI18n } from '@/lib/i18n';

/** A thin strip at the top of every page of a demo deployment, so nobody mistakes it for the real thing. */
export function DemoRibbon() {
  const { tx } = useI18n();
  return (
    <p role="note" className="bg-[#171717] px-3 py-1.5 text-center text-[12.5px] font-bold text-[#F5D900]">
      {tx('ডেমো সংস্করণ: পরীক্ষার জন্য, আসল গ্রাহকদের জন্য নয়। কোনো SMS পাঠানো হয় না।', 'Demo version: for trying the app, not for real customers. No SMS is sent.')}
    </p>
  );
}
