export interface ProfileDraft {
  fullName: string
  phone: string
  bio: string
  companyName: string
  licenseNumber: string
  notificationPreferences: Record<string, boolean>
}

const textFields = ['fullName', 'phone', 'bio', 'companyName', 'licenseNumber'] as const

export function normalizeProfileDraft(draft: ProfileDraft): ProfileDraft {
  return { ...draft, ...Object.fromEntries(textFields.map(key => [key, draft[key].trim()])) }
}

/** Refresh untouched fields without losing local edits or unknown preference keys. */
export function rebaseProfileDraft(saved: ProfileDraft, draft: ProfileDraft, latest: ProfileDraft): ProfileDraft {
  const next = { ...latest, notificationPreferences: { ...latest.notificationPreferences } }
  for (const key of textFields) if (draft[key] !== saved[key]) next[key] = draft[key]
  for (const key of new Set([...Object.keys(saved.notificationPreferences), ...Object.keys(draft.notificationPreferences)])) {
    const draftValue = draft.notificationPreferences[key]
    if (draftValue !== saved.notificationPreferences[key]) {
      if (draftValue === undefined) delete next.notificationPreferences[key]
      else next.notificationPreferences[key] = draftValue
    }
  }
  return next
}

/** Send only explicit edits. Saving a bio must not rewrite contact or role fields. */
export function changedProfileFields(saved: ProfileDraft, draft: ProfileDraft): Partial<ProfileDraft> {
  const before = normalizeProfileDraft(saved)
  const after = normalizeProfileDraft(draft)
  const changes: Partial<ProfileDraft> = {}
  for (const key of textFields) if (after[key] !== before[key]) changes[key] = after[key]
  const keys = new Set([...Object.keys(before.notificationPreferences), ...Object.keys(after.notificationPreferences)])
  if ([...keys].some(key => before.notificationPreferences[key] !== after.notificationPreferences[key])) {
    changes.notificationPreferences = after.notificationPreferences
  }
  return changes
}
