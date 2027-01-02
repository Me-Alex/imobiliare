import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  poweredByHeader: false,
  ...(process.env.NEXT_PUBLIC_OUTPUT_EXPORT === '1'
    ? { output: 'export' as const, images: { unoptimized: true } }
    : {
        // Cloudflare Pages compatibility
        images: {
          unoptimized: true,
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
      "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://nominatim.openstreetmap.org https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://imobiliare.petrisorflorea879.workers.dev https://hqsimobiliare.ro https://*.hqsimobiliare.ro",
      "frame-src 'self' https://my.matterport.com https://kuula.co",
      "frame-ancestors 'none'",
      "form-action 'self'",
      "base-uri 'self'",
      "object-src 'none'",
    ].join('; ')

    return [
      {
        source: '/sw.js',
        headers: [
          { key: 'Cache-Control', value: 'public, max-age=0, must-revalidate' },
          { key: 'Service-Worker-Allowed', value: '/' },
        ],
      },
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
