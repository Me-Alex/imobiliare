import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.NEXT_PUBLIC_OUTPUT_EXPORT === '1'
    ? { output: 'export' as const, images: { unoptimized: true } }
    : {
        // Cloudflare Pages compatibility
        images: {
          // Cloudflare Worker has no Next image optimizer; keep
          // unoptimized but pin the remote allow-list to hosts the
          // app actually serves (Supabase storage, demo Unsplash).
          unoptimized: true,
          remotePatterns: [
            { protocol: 'https', hostname: '*.supabase.co', pathname: '/storage/v1/object/public/**' },
            { protocol: 'https', hostname: 'images.unsplash.com' },
          ],
        },
      }),
  reactStrictMode: true,
  async headers() {
    // Content-Security-Policy: deliberately conservative. The platform
    // embeds map tiles from OpenStreetMap, allows Supabase + Cloudflare
    // Worker origins, and only permits inline scripts for the Next.js
    // runtime plus the `__name` polyfill in the root layout. If you add
    // new third-party origins (analytics, video, etc.) update the
    // corresponding directive here — do NOT loosen `'unsafe-inline'`
    // for scripts without auditing every inline <script> in the app.
    const scriptSources = process.env.NODE_ENV === 'development'
      ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://*.supabase.co"
      : "script-src 'self' 'unsafe-inline' https://*.supabase.co"
    const csp = [
      "default-src 'self'",
      // Turbopack uses eval for development source maps. Production keeps
      // the stricter eval-free policy used by the deployed worker.
      scriptSources,
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data: https://fonts.gstatic.com",
      // Connect targets used by the running app: Supabase REST/Realtime,
      // Cloudflare Worker endpoints, the geocoder (Nominatim) and tile
      // servers for Leaflet. Add new origins explicitly; avoid wildcards.
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://nominatim.openstreetmap.org https://*.tile.openstreetmap.org https://hqs-imobiliare.floreaalexandru2002.workers.dev",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join('; ')

    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          {
            key: 'Permissions-Policy',
            value: 'camera=(), microphone=(), geolocation=()',
          },
          // Only sent over HTTPS in browsers that opt-in. Safe to always set
          // because the app is HTTPS-only in production.
          {
            key: 'Strict-Transport-Security',
            value: 'max-age=63072000; includeSubDomains; preload',
          },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
    ]
  },
};

export default nextConfig;
