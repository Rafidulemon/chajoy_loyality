'use client';
/** The owner's settings: the public part every app reads (contact, links, undo window), and the full set for management. */
import useSWR from 'swr';
import { DEFAULT_SETTINGS, publicPart, type AppSettings, type PublicSettings } from '@/lib/domain/settings';

export const PUBLIC_SETTINGS_KEY = '/api/settings';
export const ADMIN_SETTINGS_KEY = '/api/admin/settings';

/** Contact details, links and the undo window. Until the first answer the defaults stand in (no links, ten minutes). */
export function usePublicSettings(): PublicSettings {
  const { data } = useSWR<PublicSettings>(PUBLIC_SETTINGS_KEY, { fallbackData: publicPart(DEFAULT_SETTINGS), revalidateOnFocus: false });
  return data ?? publicPart(DEFAULT_SETTINGS);
}

/** Every setting, for management (managers read, the owner saves). `settings` is null until loaded. */
export function useAdminSettings(enabled = true) {
  const { data, error, isLoading, mutate } = useSWR<AppSettings>(enabled ? ADMIN_SETTINGS_KEY : null);
  return { settings: data ?? null, error, loading: enabled && isLoading, mutate };
}
