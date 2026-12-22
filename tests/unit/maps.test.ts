import { describe, expect, it } from 'vitest';
import { coordsFrom, inBangladesh, isShortMapsLink } from '@/lib/domain/maps';

describe('coordinates from a pasted Google Maps link', () => {
  it('prefers the place pin over the map centre', () => {
    const link = 'https://www.google.com/maps/place/CHAJOY+-+Mirpur+10/@23.8066,90.37,17z/data=!4m6!3m5!1s0x0:0x1!8m2!3d23.8066217!4d90.3719791!16s';
    expect(coordsFrom(link)).toEqual({ lat: 23.8066217, lng: 90.3719791 });
  });
  it('reads the map centre, a query and plain "lat, lng"', () => {
    expect(coordsFrom('https://www.google.com/maps/@23.75,90.39,15z')).toEqual({ lat: 23.75, lng: 90.39 });
    expect(coordsFrom('https://maps.google.com/?q=23.7101,90.4071')).toEqual({ lat: 23.7101, lng: 90.4071 });
    expect(coordsFrom('https://www.google.com/maps/search/?api=1&query=22.36%2C91.81')).toEqual({ lat: 22.36, lng: 91.81 });
    expect(coordsFrom(' 23.8, 90.4 ')).toEqual({ lat: 23.8, lng: 90.4 });
  });
  it('gives null for text without coordinates and spots short links', () => {
    expect(coordsFrom('Mirpur 10 roundabout')).toBeNull();
    expect(coordsFrom('https://maps.app.goo.gl/abc123')).toBeNull();
    expect(isShortMapsLink('https://maps.app.goo.gl/abc123')).toBe(true);
    expect(isShortMapsLink('https://www.google.com/maps/@23.75,90.39,15z')).toBe(false);
  });
  it('knows Bangladesh from a swapped pair', () => {
    expect(inBangladesh(23.8, 90.4)).toBe(true);
    expect(inBangladesh(21.41, 91.98)).toBe(true);
    expect(inBangladesh(90.4, 23.8)).toBe(false);
  });
});
