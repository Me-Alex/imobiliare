import { ImageResponse } from 'next/og'
import { OG_IMAGE_SIZE, type ShareCardContent } from './share-cards'

/**
 * Typographic share-card renderer (Phase 8 slice 1).
 *
 * Workers compatibility: ImageResponse (@vercel/og: satori + resvg/yoga
 * wasm) runs in the OpenNext nodejs runtime conversion; no Node fs, no
 * native modules are used here. Fonts are fetched as TTF from Google
 * Fonts at runtime (latin-ext included, so ș/ț render) and cached in
 * module scope; if the fetch fails the card still renders in the
 * bundled fallback face rather than erroring the share preview.
 * Not yet verified on the deployed Worker (deploy path still broken) —
 * verified locally via dev server PNG output.
 */

interface OgFont {
  name: string
  data: ArrayBuffer
  weight: 400 | 600
  style: 'normal'
}

let fontsPromise: Promise<OgFont[]> | null = null

async function loadFonts(): Promise<OgFont[]> {
  try {
    const css = await fetch(
      'https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,600&family=Archivo:wght@400;600&display=swap',
      { headers: { 'User-Agent': 'Mozilla/5.0' } },
    ).then((r) => (r.ok ? r.text() : ''))
    const blocks = [...css.matchAll(/font-family:\s*'([^']+)'[^}]*?font-weight:\s*(\d+)[^}]*?url\((https:[^)]+\.ttf)\)/g)]
    const fonts: OgFont[] = []
    for (const [, name, weight, url] of blocks) {
      if (!name || !url) continue
      const data = await fetch(url).then((r) => (r.ok ? r.arrayBuffer() : null))
      if (data) {
        fonts.push({ name, data, weight: weight === '600' ? 600 : 400, style: 'normal' })
      }
    }
    return fonts
  } catch {
    return []
  }
}

function getFonts(): Promise<OgFont[]> {
  fontsPromise ??= loadFonts()
  return fontsPromise
}

const PAPER = '#faf6ef'
const INK = '#1d1a15'
const MUTED = '#5f574b'
const PRIMARY = '#145c3f'
const HAIRLINE = '#e0d6c2'

export async function shareCardImage(content: ShareCardContent): Promise<ImageResponse> {
  const fonts = await getFonts()
  const hasFraunces = fonts.some((f) => f.name === 'Fraunces')
  const display = hasFraunces ? 'Fraunces' : 'Archivo'
  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'column',
          backgroundColor: PAPER,
          color: INK,
          padding: '56px 72px',
          fontFamily: 'Archivo',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: `2px solid ${HAIRLINE}`,
            paddingBottom: 24,
          }}
        >
          <div style={{ display: 'flex', fontSize: content.badge ? 23 : 26, fontWeight: 600, letterSpacing: 3, color: PRIMARY, maxWidth: content.badge ? '62%' : '100%' }}>
            {content.eyebrow.toLocaleUpperCase('ro-RO')}
          </div>
          {content.badge ? (
            <div
              style={{
                display: 'flex',
                fontSize: 24,
                fontWeight: 600,
                color: '#ffffff',
                backgroundColor: '#b3261e',
                padding: '8px 18px',
                borderRadius: 6,
              }}
            >
              {content.badge}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            flexGrow: 1,
            justifyContent: 'center',
            gap: 28,
          }}
        >
          <div
            style={{
              display: 'flex',
              fontFamily: display,
              fontSize: content.title.length > 60 ? 58 : 76,
              fontWeight: 600,
              lineHeight: 1.08,
            }}
          >
            {content.title}
          </div>
          {content.figure ? (
            <div style={{ display: 'flex', fontSize: 64, fontWeight: 600, color: PRIMARY }}>
              {content.figure}
            </div>
          ) : null}
          {content.facts.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16 }}>
              {content.facts.map((fact) => (
                <div
                  key={fact}
                  style={{
                    display: 'flex',
                    fontSize: 30,
                    color: MUTED,
                    border: `2px solid ${HAIRLINE}`,
                    borderRadius: 6,
                    padding: '10px 20px',
                    backgroundColor: '#fffdf8',
                  }}
                >
                  {fact}
                </div>
              ))}
            </div>
          ) : null}
        </div>

        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            borderTop: `2px solid ${HAIRLINE}`,
            paddingTop: 24,
            fontSize: 26,
            color: MUTED,
          }}
        >
          <div style={{ display: 'flex', fontWeight: 600, color: INK }}>{content.footer}</div>
          <div style={{ display: 'flex' }}>București</div>
        </div>
      </div>
    ),
    {
      ...OG_IMAGE_SIZE,
      ...(fonts.length > 0 ? { fonts } : {}),
      headers: {
        // Share crawlers cache aggressively anyway; keep our own cache
        // short enough that a price change shows up within the hour.
        'Cache-Control': 'public, max-age=3600, s-maxage=3600',
      },
    },
  )
}
