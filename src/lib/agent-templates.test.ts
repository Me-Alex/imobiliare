import { describe, expect, it } from 'vitest'
import {
  agentTemplateError, isAgentTemplatesMissingError, renderAgentTemplate,
} from './agent-templates'

const body = 'Bună ziua, {nume_client}! Proprietatea „{titlu_proprietate}” din {zona} costă {pret}. Bugetul dvs.: {buget}. — {agent}'

describe('agent response templates (Phase 112)', () => {
  it('fills placeholders only from real lead/listing fields', () => {
    const rendered = renderAgentTemplate(body, {
      leadName: 'Ana Pop', propertyTitle: 'Apartament 3 camere', zone: 'Floreasca',
      price: 145000, currency: 'EUR', budgetMin: 120000, budgetMax: 150000,
      agentName: 'Mihai Ionescu',
    })
    expect(rendered.ready).toBe(true)
    expect(rendered.text).toContain('Bună ziua, Ana Pop!')
    expect(rendered.text).toContain('145.000 EUR')
    expect(rendered.text).toContain('120.000 EUR – 150.000 EUR')
  })

  it('missing values stay visible and block ready', () => {
    const rendered = renderAgentTemplate(body, { leadName: 'Ana' })
    expect(rendered.ready).toBe(false)
    expect(rendered.missing).toContain('pret')
    expect(rendered.text).toContain('[lipsă: pret]')
    expect(rendered.text).not.toContain('{pret}')
  })

  it('unknown placeholders are refused at save time', () => {
    expect(agentTemplateError('Salut', 'Bună {telefon}!')).toContain('Placeholder necunoscut')
    expect(agentTemplateError('', 'x')).toContain('titlu')
    expect(agentTemplateError('Salut', 'Bună {nume_client}!')).toBeNull()
  })

  it('pre-migration errors are recognised for grace state', () => {
    expect(isAgentTemplatesMissingError({ code: '42P01' })).toBe(true)
    expect(isAgentTemplatesMissingError({ code: 'PGRST205' })).toBe(true)
    expect(isAgentTemplatesMissingError({ code: '42501', message: 'denied' })).toBe(false)
  })
})
