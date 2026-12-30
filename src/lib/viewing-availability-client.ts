'use client'

import { supabase } from '@/lib/supabase'
import {
  addDays,
  bucharestDateOf,
  isAvailabilityMissingError,
  VIEWING_HORIZON_DAYS,
  type AvailabilityPayload,
} from '@/lib/viewing-availability'

export type AvailabilityLoadResult =
  | { state: 'ready'; payload: AvailabilityPayload }
  | { state: 'migration-pending' }
  | { state: 'error'; message: string }

interface AvailabilityRpcRow {
  agents?: Array<{ id: string; name: string; role: string }> | null
  windows?: Array<{
    agent_id: string; weekday: number; start_time: string; end_time: string
    slot_minutes: number; buffer_minutes: number
  }> | null
  exceptions?: Array<{
    agent_id: string; exception_date: string; is_off: boolean
    start_time: string | null; end_time: string | null
    slot_minutes: number; buffer_minutes: number
  }> | null
  recurring_exceptions?: Array<{
    agent_id: string; weekday: number; interval_weeks: number
    anchor_date: string; start_date: string; end_date: string | null
    is_off: boolean; start_time: string | null; end_time: string | null
    slot_minutes: number; buffer_minutes: number
  }> | null
  busy?: Array<{ agent_id: string; start_at: string; end_at: string }> | null
  preferred_agent_id?: string | null
}

/**
 * Loads real agent availability via the security-definer RPC.
 * Before migration 20261229030000 is applied the RPC does not exist:
 * callers must switch to request mode, never invent slots.
 */
export async function loadViewingAvailability(
  propertyReference: string | null,
): Promise<AvailabilityLoadResult> {
  const today = bucharestDateOf(new Date())
  const { data, error } = await supabase.rpc('viewing_availability', {
    p_from: today,
    p_to: addDays(today, VIEWING_HORIZON_DAYS),
    p_property_reference: propertyReference,
  })
  if (error) {
    if (isAvailabilityMissingError(error)) return { state: 'migration-pending' }
    return { state: 'error', message: error.message }
  }
  const row = (data ?? {}) as AvailabilityRpcRow
  return {
    state: 'ready',
    payload: {
      agents: (row.agents ?? []).map((agent) => ({
        id: agent.id,
        name: agent.name,
        role: agent.role === 'ADMIN' ? 'ADMIN' as const : 'AGENT' as const,
      })),
      windows: (row.windows ?? []).map((window) => ({
        agentId: window.agent_id,
        weekday: window.weekday,
        startTime: window.start_time,
        endTime: window.end_time,
        slotMinutes: window.slot_minutes,
        bufferMinutes: window.buffer_minutes,
      })),
      exceptions: (row.exceptions ?? []).map((exception) => ({
        agentId: exception.agent_id,
        date: exception.exception_date,
        isOff: exception.is_off,
        startTime: exception.start_time,
        endTime: exception.end_time,
        slotMinutes: exception.slot_minutes,
        bufferMinutes: exception.buffer_minutes,
      })),
      // Absent from the pre-Phase-35 RPC: honestly none, not an error.
      recurringExceptions: (row.recurring_exceptions ?? []).map((rule) => ({
        agentId: rule.agent_id,
        weekday: rule.weekday,
        intervalWeeks: rule.interval_weeks,
        anchorDate: rule.anchor_date,
        startDate: rule.start_date,
        endDate: rule.end_date,
        isOff: rule.is_off,
        startTime: rule.start_time,
        endTime: rule.end_time,
        slotMinutes: rule.slot_minutes,
        bufferMinutes: rule.buffer_minutes,
      })),
      busy: (row.busy ?? []).map((range) => ({
        agentId: range.agent_id,
        startAt: range.start_at,
        endAt: range.end_at,
      })),
      preferredAgentId: row.preferred_agent_id ?? null,
    },
  }
}
