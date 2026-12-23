/**
 * Coordinates from what an admin pastes: a Google Maps link or "lat, lng". The place pin in a link (!3d…!4d…) wins over the
 * map's centre (@lat,lng), which is where the map was looking, not necessarily the outlet. Short links (maps.app.goo.gl)
 * hide the coordinates until they are opened, so they give null and the screen says to paste the full address instead.
 */
export function coordsFrom(text: string): { lat: number; lng: number } | null {
  const s = decodeURIComponent(text.trim().replace(/\+/g, ' '));
  const num = '(-?\\d{1,3}(?:\\.\\d+)?)';
  const patterns = [
    new RegExp(`!3d${num}!4d${num}`),
    new RegExp(`@${num},${num}`),
    new RegExp(`[?&](?:q|ll|query|destination|center)=${num}\\s*,\\s*${num}`, 'i'),
    new RegExp(`^${num}\\s*,\\s*${num}$`),
  ];
  for (const p of patterns) {
    const m = s.match(p);
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return { lat, lng };
  }
  return null;
}

/** Whether a pasted link is a Google short link, which has to be opened before its coordinates can be read. */
export const isShortMapsLink = (text: string) => /maps\.app\.goo\.gl|goo\.gl\/maps/i.test(text);

/** Inside Bangladesh (the same box the server checks), so swapped or mistyped coordinates are caught before saving. */
export const inBangladesh = (lat: number, lng: number) => lat >= 20.5 && lat <= 26.7 && lng >= 88 && lng <= 92.7;
