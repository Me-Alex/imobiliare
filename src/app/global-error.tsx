'use client'

import { useEffect } from 'react'
import { reportClientError } from '@/lib/client-error-report'

/**
 * Last-resort boundary: replaces the root layout when it fails, so it must
 * render its own <html>/<body> and cannot rely on app styles or components.
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Eroare critică:', error)
    reportClientError({ kind: 'global', errorName: error.name, digest: error.digest })
  }, [error])

  return (
    <html lang="ro">
      <body
        style={{
          margin: 0,
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: '#FAF6EF',
          color: '#1D1A15',
          fontFamily: 'system-ui, sans-serif',
          padding: '1rem',
        }}
      >
        <main style={{ maxWidth: '28rem', textAlign: 'center' }}>
          <h1 style={{ fontSize: '1.5rem', marginBottom: '0.5rem' }}>
            Ceva nu a mers bine
          </h1>
          <p style={{ color: '#5F574B', lineHeight: 1.6 }}>
            A apărut o eroare neașteptată. Te rugăm să încerci din nou sau să
            revii mai târziu.
          </p>
          {error.digest && (
            <p style={{ fontSize: '0.75rem', color: '#5F574B' }}>
              Cod de referință: {error.digest}
            </p>
          )}
          <button
            onClick={reset}
            style={{
              marginTop: '1rem',
              padding: '0.625rem 1.25rem',
              borderRadius: '0.375rem',
              border: 'none',
              background: '#145C3F',
              color: '#FFFDF8',
              cursor: 'pointer',
              fontSize: '0.9375rem',
            }}
          >
            Reîncearcă
          </button>
        </main>
      </body>
    </html>
  )
}
