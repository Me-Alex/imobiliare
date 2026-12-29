import { ImageResponse } from 'next/og'
import { ICON_INK, ICON_MARK, iconGeometry } from './app-icon'

/**
 * Runtime app-icon renderer (Phase 8 slice 2, revised). Same
 * Workers-compatible shape as the share cards (src/lib/og-card.tsx):
 * ImageResponse/satori, no fs, no native modules, no fonts needed —
 * the mark is pure geometry from src/lib/app-icon.ts. Replaces the
 * committed PNGs under public/icons/ (binary assets blocked the
 * UTF-8-only push path); URLs are unchanged via route handlers
 * under src/app/icons/.
 */
export function appIconImage(size: number, maskable = false): ImageResponse {
  const geo = iconGeometry(size, maskable)
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          background: geo.background ?? 'transparent',
        }}
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <rect
            x={geo.inset}
            y={geo.inset}
            width={size - geo.inset * 2}
            height={size - geo.inset * 2}
            rx={geo.radius}
            fill={ICON_INK}
          />
          {geo.polygons.map((points) => (
            <polygon key={points} points={points} fill={ICON_MARK} />
          ))}
        </svg>
      </div>
    ),
    {
      width: size,
      height: size,
      headers: {
        // Icons change rarely; the service worker precache is
        // versioned separately (SW_VERSION in src/lib/pwa.ts).
        'Cache-Control': 'public, max-age=86400, stale-while-revalidate=604800',
      },
    },
  )
}
