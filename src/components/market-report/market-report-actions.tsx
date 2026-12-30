'use client'

import { Download, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { marketReportFilename } from '@/lib/market-report'

/**
 * Report export actions (Phase 47). Print/PDF uses the existing
 * mechanism (window.print + the global print stylesheet that drops
 * site chrome, as in the valuation/calculator summaries): the PDF is
 * produced by the browser's print dialog, not generated or stored by
 * the server. CSV/text download the exact figures shown on the page.
 */
export function MarketReportActions({
  month,
  csv,
  text,
}: {
  month: string
  csv: string
  text: string
}) {
  const download = (content: string, extension: 'csv' | 'txt') => {
    const blob = new Blob([content], {
      type: extension === 'csv' ? 'text/csv;charset=utf-8' : 'text/plain;charset=utf-8',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = marketReportFilename(month, extension)
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="flex flex-wrap items-center gap-2 print:hidden">
      <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => window.print()}>
        <Printer className="h-4 w-4" aria-hidden="true" />
        Printează / salvează PDF
      </Button>
      <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => download(csv, 'csv')}>
        <Download className="h-4 w-4" aria-hidden="true" />
        Descarcă CSV
      </Button>
      <Button type="button" variant="outline" className="min-h-11 gap-2" onClick={() => download(text, 'txt')}>
        <Download className="h-4 w-4" aria-hidden="true" />
        Descarcă text
      </Button>
      <p className="w-full text-xs text-muted-foreground">
        PDF-ul se produce din dialogul de printare al browserului („Salvează ca PDF”);
        serverul nu generează și nu stochează fișierul.
      </p>
    </div>
  )
}
