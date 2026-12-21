'use client';

import { useMemo } from 'react';
import useSWR from 'swr';
import type { NotificationDto, NotificationsDto } from '@/lib/contracts/dto';
import type { Text } from '@/lib/i18n';
import { clock, day, groupLabel } from '@/lib/format';
import { api } from './client';

const t = (bn: string, en: string): Text => ({ bn, en });
type Pair = { bn?: string; en?: string } | null | undefined;
const pair = (v: unknown): Pair => (v && typeof v === 'object' ? (v as Pair) : null);

/** A notification as the screen draws it. The text is built here from the kind and details, so it follows the language setting. */
export type NotificationView = { id: string; color: string; mark: string; title: Text; body: Text; time: Text; unread: boolean; /** The voucher a reward notification is about. */ voucherId?: string };

export function toNotification(n: NotificationDto, now = Date.now()): NotificationView {
  const at = Date.parse(n.createdAt);
  const time = groupLabel(at, now).en === 'Today' ? clock(at) : day(at);
  const title = pair(n.params.title);
  const item = pair(n.params.item);
  const base = { id: n.id, time, unread: !n.read };
  switch (n.kind) {
    case 'welcome':
      return { ...base, color: '#C5E47D', mark: '↻', title: t('চা জয় লয়্যালটিতে স্বাগতম', 'Welcome to ChaJoy Loyalty'), body: t('যেকোনো আউটলেটে QR দেখিয়ে স্ট্যাম্প জমানো শুরু করুন।', 'Show your QR at any ChaJoy outlet to start collecting stamps.') };
    case 'reward-unlocked':
      return {
        ...base,
        // Pink star, the same mark rewards have in the history.
        color: '#FF8A9A',
        mark: '★',
        voucherId: typeof n.params.voucherId === 'string' ? n.params.voucherId : undefined,
        title: t(`রিওয়ার্ড আনলক: ${title?.bn ?? ''}`, `Reward unlocked: ${title?.en ?? ''}`),
        body: t('যেকোনো আউটলেটে ভাউচার দেখিয়ে নিন।', 'Show the voucher at any ChaJoy outlet to get it.'),
      };
    case 'reward-redeemed':
      return {
        ...base,
        color: '#C5E47D',
        mark: '✓',
        title: t('রিওয়ার্ড নেওয়া হয়েছে', 'Reward redeemed'),
        body: t(`${item?.bn ?? title?.bn ?? 'Reward'} নিয়েছেন। মজা করে খান!`, `You got ${item?.en ?? title?.en ?? 'your reward'}. Enjoy!`),
      };
    case 'offer-claimed':
      return { ...base, color: '#FF8A9A', mark: '2×', title: t('অফার নেওয়া হয়েছে', 'Offer claimed'), body: t('আপনার কার্ড আপডেট হয়েছে।', 'Your card was updated.') };
  }
}

/** The customer's notifications, newest first, with a way to mark them all read. */
export function useNotifications() {
  const { data, isLoading, mutate } = useSWR<NotificationsDto>('/api/me/notifications', { refreshInterval: 30_000 });
  const items = useMemo(() => (data?.items ?? []).map((n) => toNotification(n)), [data]);
  return {
    items,
    unread: data?.unread ?? 0,
    loading: isLoading,
    markAllRead: async () => {
      await api.post('/api/me/notifications');
      await mutate();
    },
  };
}
