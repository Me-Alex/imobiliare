'use client'

import { useEffect } from 'react'
import { reportClientError } from '@/lib/client-error-report'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
} from '@/components/ui/card'

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Eroare neașteptată:', error)
    reportClientError({ kind: 'render', errorName: error.name, digest: error.digest })
  }, [error])

  return (
    <div className="flex min-h-[60vh] items-center justify-center bg-background px-4 py-16">
      <Card className="w-full max-w-md">
        <CardHeader className="flex flex-col items-center gap-4 pb-2 text-center">
          <p className="eyebrow">Eroare</p>
          <h2 className="text-2xl font-semibold tracking-tight text-foreground">
            Ceva nu a mers bine
          </h2>
          <p className="text-muted-foreground">
            A apărut o eroare neașteptată. Te rugăm să încerci din nou sau să
            revii mai târziu.
          </p>
        </CardHeader>

        <CardContent className="text-center">
          {error.digest && (
            <p className="rounded-md bg-muted px-4 py-2 text-xs tabular-nums text-muted-foreground">
              Cod de referință: {error.digest}
            </p>
          )}
        </CardContent>

        <CardFooter className="flex-col gap-3">
          <Button onClick={reset} className="w-full">
            Reîncearcă
          </Button>
          <Button
            variant="outline"
            className="w-full"
            onClick={() => (window.location.href = '/')}
          >
            Mergi la pagina principală
          </Button>
        </CardFooter>
      </Card>
    </div>
  )
}
