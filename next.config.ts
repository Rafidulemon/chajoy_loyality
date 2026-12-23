import type { NextConfig } from 'next';

const production = process.env.NODE_ENV === 'production';

/**
 * Headers for every response. The content security policy is deliberately small: it stops the app being shown inside another
 * site (clickjacking), blocks injected <base> tags and form posts to other sites, and forbids plugins, without restricting
 * scripts (a script policy needs a nonce on every request). The camera is allowed for the cashier's QR scanner and location for
 * the Outlets page. HSTS is only sent in production, where the site is served over HTTPS.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(self), geolocation=(self), microphone=(), payment=()' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' }] : []),
];

/** Addresses from before each kind of account had its own sign-in page, still on printed QR posters and in bookmarks. */
const moved = [
  { source: '/login', destination: '/auth/login' },
  { source: '/signup', destination: '/auth/signup' },
  { source: '/forgot-password', destination: '/auth/forgot-password' },
  { source: '/staff/login', destination: '/auth/cashier' },
  { source: '/owner/:path*', destination: '/admin/:path*' },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  async redirects() {
    return moved.map((m) => ({ ...m, permanent: false }));
  },
  async headers() {
    return [
      { source: '/:path*', headers: securityHeaders },
      // The push service worker must always be fetched fresh, or a fixed version would take days to reach phones that already have it.
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }, { key: 'Service-Worker-Allowed', value: '/' }] },
    ];
  },
};

export default nextConfig;
