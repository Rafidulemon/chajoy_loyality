'use client';
/**
 * Management's side of Penguin Run: the poster ads shown inside outlets in the game, and the game's reward and rules.
 * Pictures are made small in the browser before upload (see `shrinkPoster`), so a phone photo of a poster just works.
 */
import useSWR from 'swr';
import type { AdminAdDto, AdminGameDto } from '@/lib/contracts/game';

export const GAME_KEYS = {
  game: '/api/admin/game',
  ads: '/api/admin/ads',
  ad: (id: string) => `/api/admin/ads/${id}`,
} as const;

export const useAdminAds = () => useSWR<AdminAdDto[]>(GAME_KEYS.ads);
export const useAdminGame = () => useSWR<AdminGameDto>(GAME_KEYS.game);

/** The server takes pictures up to 400 KB; this leaves room for the base64 wrapping and headers. */
const TARGET_BYTES = 380 * 1024;

/**
 * Turns a picked file into a WebP data URL the server accepts: fits it inside a portrait phone screen (1080 × 1920 at
 * most) and lowers the quality, then the size, until it is under the limit. Throws when the file is not a picture.
 */
export async function shrinkPoster(file: File): Promise<{ dataUrl: string; width: number; height: number }> {
  if (!file.type.startsWith('image/')) throw new Error('not an image');
  const bitmap = await createImageBitmap(file);
  try {
    let scale = Math.min(1, 1080 / bitmap.width, 1920 / bitmap.height);
    for (let attempt = 0; attempt < 8; attempt++) {
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('no canvas');
      ctx.drawImage(bitmap, 0, 0, width, height);
      for (const quality of [0.86, 0.78, 0.68, 0.58]) {
        const dataUrl = canvas.toDataURL('image/webp', quality);
        // Browsers without WebP encoding fall back to PNG, which the server also takes.
        const bytes = Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);
        if (bytes <= TARGET_BYTES) return { dataUrl, width, height };
      }
      scale *= 0.8;
    }
    throw new Error('too large');
  } finally {
    bitmap.close();
  }
}
