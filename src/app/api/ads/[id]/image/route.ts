import { z } from 'zod';
import { adImage } from '@/server/domain/admin-ads';
import { fail } from '@/server/errors';
import { publicRoute } from '@/server/http';

const params = z.object({ id: z.uuid() });

/**
 * An ad's poster. The address carries a version (?v=), so the picture can be cached for good. Served with its checked
 * type, no sniffing and no scripts, since it was uploaded through management.
 */
export const GET = publicRoute({ params }, async ({ params: p }) => {
  const image = await adImage(p.id);
  if (!image) throw fail.notFound('Picture');
  return new Response(image.bytes, {
    headers: {
      'Content-Type': image.type,
      'Content-Length': String(image.bytes.length),
      'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'",
    },
  });
});
