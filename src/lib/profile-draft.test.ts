import { describe, expect, it } from 'vitest'
import { changedProfileFields, normalizeProfileDraft, rebaseProfileDraft, type ProfileDraft } from './profile-draft'

const saved: ProfileDraft = {
  fullName: 'Ana Pop', phone: '+40 700 000 000', bio: 'Caut o casă.',
  companyName: 'Companie', licenseNumber: '123', notificationPreferences: { news: true, legacy: false },
}

describe('profile draft integrity', () => {
  it('sends only the edited field and preserves intentional clearing', () => {
    expect(changedProfileFields(saved, { ...saved, bio: '  ' })).toEqual({ bio: '' })
    expect(changedProfileFields(saved, { ...saved, bio: '  Altă descriere.  ' })).toEqual({ bio: 'Altă descriere.' })
  })
  it('treats whitespace-only edits as no server change', () => {
    expect(changedProfileFields(saved, { ...saved, fullName: ' Ana Pop ', phone: ` ${saved.phone} ` })).toEqual({})
  })
  it('normalizes every editable string, including company and license', () => {
    expect(normalizeProfileDraft({ ...saved, fullName: ' Ana ', phone: ' 123 ', bio: ' Text ', companyName: ' Firmă ', licenseNumber: ' Cod ' }))
      .toEqual({ ...saved, fullName: 'Ana', phone: '123', bio: 'Text', companyName: 'Firmă', licenseNumber: 'Cod' })
  })
  it('keeps local edits while refreshing untouched fields', () => {
    const latest = { ...saved, fullName: 'Ana Nou', phone: '456', bio: 'Actualizare externă' }
    const rebased = rebaseProfileDraft(saved, { ...saved, bio: 'Ciorna mea' }, latest)
    expect(rebased).toEqual({ ...latest, bio: 'Ciorna mea' })
    expect(changedProfileFields(latest, rebased)).toEqual({ bio: 'Ciorna mea' })
  })
  it('merges server preference additions with local changes without discarding unknown keys', () => {
    const latest = { ...saved, notificationPreferences: { news: true, legacy: true, future: true } }
    const rebased = rebaseProfileDraft(saved, { ...saved, notificationPreferences: { ...saved.notificationPreferences, news: false } }, latest)
    expect(changedProfileFields(latest, rebased)).toEqual({ notificationPreferences: { news: false, legacy: true, future: true } })
    expect(latest.notificationPreferences.news).toBe(true)
  })
  it('accepts canonical server values when there is no local change', () => {
    const latest = { ...saved, bio: 'Actualizat' }
    expect(rebaseProfileDraft(saved, saved, latest)).toEqual(latest)
  })
})
