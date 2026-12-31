/**
 * Moderation signals (Phase 97): duplicate/fake context surfaced to
 * the human moderation queue.
 *
 * Signals are exact counts over the report rows the admin route
 * already fetched (basis stated, capped fetch disclosed by the
 * caller) — never a score, verdict or automated action. A repeat
 * count can mean a genuinely bad listing or a coordinated reporter;
 * only the human moderator decides, with the recorded-reason flow
 * from Phase 82. Duplicate-listing clusters themselves live in the
 * admin data-quality scan (Phase 62, duplicate-depth.ts); the
 * 'duplicat' report category count here points moderators at it.
 */

export interface SignalReportRow {
  id: string
  property_id: string
  reporter_id: string | null
  category: string
  status: string
}

export interface ModerationSignals {
  /** Reports (any status) for the same property in the fetched set. */
  reportsForProperty: number
  /** Still-open reports for the same property. */
  openReportsForProperty: number
  /** Reports by the same reporter in the fetched set (null reporter → 1). */
  reportsByReporter: number
  /** 'duplicat'-category reports for the same property. */
  duplicateReportsForProperty: number
  /** Human-readable signal lines, empty when nothing repeats. */
  lines: string[]
}

export function moderationSignals(
  report: SignalReportRow,
  all: readonly SignalReportRow[],
): ModerationSignals {
  const forProperty = all.filter((row) => row.property_id === report.property_id)
  const openForProperty = forProperty.filter((row) => row.status === 'OPEN')
  const byReporter = report.reporter_id
    ? all.filter((row) => row.reporter_id === report.reporter_id)
    : [report]
  const duplicateForProperty = forProperty.filter(
    (row) => row.category === 'duplicat',
  )

  const lines: string[] = []
  if (forProperty.length > 1) {
    lines.push(
      `${forProperty.length} raportări pentru acest anunț în coada încărcată (${openForProperty.length} deschise)`,
    )
  }
  if (duplicateForProperty.length > 0) {
    lines.push(
      `${duplicateForProperty.length} raportări „anunț duplicat” — verifică și scanarea de duplicate din Calitatea datelor`,
    )
  }
  if (byReporter.length > 1) {
    lines.push(`${byReporter.length} raportări de la același utilizator în coada încărcată`)
  }

  return {
    reportsForProperty: forProperty.length,
    openReportsForProperty: openForProperty.length,
    reportsByReporter: byReporter.length,
    duplicateReportsForProperty: duplicateForProperty.length,
    lines,
  }
}
