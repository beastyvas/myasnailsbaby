/** @type {import('next').NextConfig} */
const nextConfig = {
  eslint: { ignoreDuringBuilds: true },
  images: {
    // Mya's portfolio and profile pictures live in Supabase Storage.
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [
      { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
    ],
  },
  async redirects() {
    // Mya's Google review form. The review text links here because texts may
    // only link to her own site.
    return [{ source: '/review', destination: 'https://g.page/r/CXG5wRVdfT4zEBM/review', permanent: false }];
  },
  async headers() {
    // Never in search results. Sent as a header as well as the page's meta
    // tag, so it holds even for a response that isn't the rendered page
    // (a redirect, an error). robots.txt must NOT block these, or Google
    // can't read this and may list the URL anyway.
    const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }];
    const PRIVATE = ['/login', '/logout', '/dashboard', '/dashboard/:path*', '/Payment', '/success', '/reschedule', '/cancel-appointment'];
    // Baseline security headers on every response. No Content-Security-Policy
    // on purpose: Stripe, Supabase, Google Fonts and Vercel's scripts make a
    // strict one easy to get wrong, and a wrong one breaks checkout.
    const security = [
      { key: 'X-Content-Type-Options', value: 'nosniff' },
      { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
      { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
      { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
      { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
    ];
    return [
      { source: '/:path*', headers: security },
      ...PRIVATE.map((source) => ({ source, headers: noindex })),
      {
        source: '/dashboard',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
      {
        source: '/dashboard/:path*',
        headers: [{ key: 'Cache-Control', value: 'no-store' }],
      },
    ];
  },
};
module.exports = nextConfig;
