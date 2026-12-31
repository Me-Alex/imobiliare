'use client'

import { useMemo } from 'react'
import {
  leadWeeklyReport,
  MIN_WEEKLY_MEDIAN_SAMPLE,
} from '@/lib/lead-weekly-report'
import type { LeadSlaRow } from '@/lib/lead-sla'
import { formatWaiting } from '@/lib/workbench'

/**
 * Weekly first-response report surface (Phase 94), shared by CRM and
 * admin. Real recorded stamps only, n= on every median, explicit
 * insufficient/empty states, caller bound stated.
 */
export function LeadWeeklyReportPanel({
  leads,
  boundNote,
  inputMayBeTruncated = false,
}: {
  leads: readonly LeadSlaRow[]
  boundNote: string
  inputMayBeTruncated?: boolean
}) {
  const report = useMemo(
    () => leadWeeklyReport(leads, { inputMayBeTruncated }),
    [leads, inputMayBeTruncated],
  )
  const rows = [...report.weeks].reverse()

  return (
    <div>
      <h3 className="text-sm font-semibold">
        Raport săptămânal de prim răspuns (ultimele {report.weeks.length} săptămâni)
      </h3>
      <p className="mt-1 text-xs leading-5 text-muted-foreground">
        Săptămâni luni–duminică (Europe/Bucharest), după data primirii solicitării.
        Mediana apare doar de la n≥{MIN_WEEKLY_MEDIAN_SAMPLE} răspunsuri înregistrate;
        repartizarea automată nu contează ca răspuns. {boundNote}
        {report.inputMayBeTruncated
          ? ' Citirea a atins limita, deci săptămânile vechi pot fi incomplete.'
          : ''}
      </p>
      {!report.hasAnyResponse ? (
        <p className="mt-3 text-sm text-muted-foreground">
          Niciun prim răspuns înregistrat în săptămânile afișate, deci nu există încă o
          statistică săptămânală. Solicitările lucrate înainte de activarea înregistrării
          sunt numărate separat și nu intră în calcul.
        </p>
      ) : null}
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="py-2 pr-3 font-medium">Săptămâna</th>
              <th className="py-2 pr-3 font-medium">Solicitări</th>
              <th className="py-2 pr-3 font-medium">Median prim răspuns</th>
              <th className="py-2 pr-3 font-medium">În termen</th>
              <th className="py-2 pr-3 font-medium">Fără înregistrare</th>
              <th className="py-2 font-medium">Încă așteaptă</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((week) => (
              <tr key={week.weekStart} className="border-b last:border-0">
                <td className="py-2 pr-3">
                  {week.weekStart} – {week.weekEnd}
                  {week.isCurrentWeek ? ' (curentă, parțială)' : ''}
                </td>
                <td className="py-2 pr-3">n={week.leadsCreated}</td>
                <td className="py-2 pr-3">
                  {week.medianResponseMs !== null
                    ? `${formatWaiting(week.medianResponseMs)} (n=${week.responded})`
                    : week.responded > 0
                      ? `date insuficiente (n=${week.responded})`
                      : 'niciun răspuns înregistrat'}
                </td>
                <td className="py-2 pr-3">
                  {week.withinTargetShare === null
                    ? '—'
                    : `${Math.round(week.withinTargetShare * 100)}% (n=${week.withinTargetSample})`}
                </td>
                <td className="py-2 pr-3">{week.unrecorded}</td>
                <td className="py-2">
                  {week.awaitingNow}
                  {week.overdueNow > 0 ? ` (${week.overdueNow} peste termen)` : ''}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {report.medianDeltaMs !== null ? (
        <p className="mt-3 text-xs leading-5 text-muted-foreground">
          Ultima săptămână completă față de precedenta: mediana este{' '}
          {report.medianDeltaMs === 0
            ? 'neschimbată'
            : `${formatWaiting(Math.abs(report.medianDeltaMs))} ${report.medianDeltaMs < 0 ? 'mai rapidă' : 'mai lentă'}`}
          . Comparația apare doar când ambele săptămâni au n≥{MIN_WEEKLY_MEDIAN_SAMPLE}.
        </p>
      ) : null}
    </div>
  )
}
