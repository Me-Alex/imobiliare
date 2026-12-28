import { test, expect, type Page, type Locator } from '@playwright/test'
import type { DealOffer, DealRoom } from '../src/lib/transaction-workspace'

const accounts: Record<string, string> = JSON.parse(process.env.AUTH_SMOKE_ACCOUNTS || '{}')
type Row = Record<string, unknown>
const deadline = '2026-10-01T09:45:27.123Z'
const titles = {
  viewing: 'Apartament ' + 'Spațios'.repeat(12),
  decision: 'Casă cu grădină',
  negotiation: 'Garsonieră Centrală',
  contract: 'Apartament pentru contract',
  closed: 'Vilă încheiată',
  'new-offer': 'Studio fără ofertă',
}
type FixtureKey = keyof typeof titles

function fixtureRooms(userId: string, role: string): DealRoom[] {
  const clientId = role === 'CLIENT' ? userId : 'qa-client'
  const ownerId = role === 'OWNER' ? userId : 'qa-owner'
  const agentId = role === 'AGENT' || role === 'ADMIN' ? userId : 'qa-agent'
  return (Object.entries(titles) as [FixtureKey, string][]).map(([key, title], index) => {
    const id = 'qa-deal-' + key
    const offer: DealOffer = {
      id: 'qa-offer-' + key, user_id: clientId, created_by: clientId, offer_kind: 'OFFER', offer_price: 145000,
      list_price: 150000, currency: 'EUR', status: key === 'contract' ? 'ACCEPTED' : 'SUBMITTED',
      notes: 'Avans de 20%, predare după semnare.', submitted_at: '2026-09-01T08:00:00Z', created_at: '2026-09-01T08:00:00Z',
    }
    return {
      id, title, property_id: 'qa-property-' + key, primary_client_id: clientId, owner_id: ownerId, agent_id: agentId,
      stage: key === 'closed' ? 'CLOSED_WON' : key === 'contract' ? 'CONTRACT' : key === 'negotiation' ? 'OFFER' : 'VIEWING',
      status: key === 'closed' ? 'CLOSED' : 'ACTIVE', next_step: 'Discută pașii cu clientul', next_step_owner_id: agentId,
      next_step_due_at: deadline, created_at: '2026-08-01T08:00:00Z', updated_at: `2026-09-0${index + 1}T08:00:00Z`,
      properties: { id: 'qa-property-' + key, title, address: 'Strada Liniștii 15, Chișinău', currency: 'EUR', price: 150000, owner_id: ownerId, agent_id: agentId },
      deal_participants: [
        { profile_id: clientId, participant_role: 'CLIENT', attendance_status: 'CONFIRMED', profiles: { id: clientId, full_name: 'Client QA ' + index, email: 'client@example.test' } },
        { profile_id: ownerId, participant_role: 'OWNER', attendance_status: 'CONFIRMED', profiles: { id: ownerId, full_name: 'Proprietar QA', email: 'owner@example.test' } },
        { profile_id: agentId, participant_role: 'AGENT', attendance_status: 'CONFIRMED', profiles: { id: agentId, full_name: 'Agent QA', email: 'agent@example.test' } },
      ],
      deal_appointments: [{ appointment_id: 'qa-visit-' + key, appointments: {
        id: 'qa-visit-' + key, requested_at: '2026-08-30T08:00:00Z', start_at: '2026-09-01T08:00:00Z', end_at: '2026-09-01T09:00:00Z',
        status: key === 'viewing' ? 'CONFIRMED' : 'COMPLETED', would_proceed: key === 'decision' || key === 'viewing' ? null : true,
        client_name: 'Client QA ' + index, staff_name: 'Agent QA', completed_at: key === 'viewing' ? null : '2026-09-01T09:00:00Z',
      } }],
      property_offers: key === 'negotiation' || key === 'contract' ? [offer] : [],
      deal_document_requirements: key === 'contract' ? [{ id: 'qa-requirement', label: 'Actul de proprietate ' + 'Complet'.repeat(10), document_type: 'OWNERSHIP', responsible_role: 'OWNER', status: 'REQUIRED' }] : [],
      deal_events: [{ id: index + 1, event_type: 'CREATED', summary: 'Dosarul a fost creat pentru client.', created_at: '2026-08-01T08:00:00Z' }],
    }
  })
}

async function openTransactions(page: Page, role = 'CLIENT', options: { failReads?: boolean; context?: string } = {}) {
  test.skip(!accounts[role] || !process.env.AUTH_SMOKE_PASSWORD, 'Dedicated demo credentials required.')
  const mock = {
    rooms: [] as DealRoom[], profile: null as Row | null, writes: [] as { resource: string; payload: Row }[],
    failReads: options.failReads ?? false, failStep: false, failTransition: false, failInsert: false,
    failReadsAfterWrite: false, holdWrite: null as Promise<void> | null, holdRead: null as Promise<void> | null,
    reads: 0, unexpectedWrites: [] as string[],
  }
  // The only real account operation is authentication. Every business request,
  // including RPCs, is intercepted before login can mount the dashboard.
  await page.route('**/rest/v1/**', async route => {
    const request = route.request()
    const url = new URL(request.url())
    const resource = url.pathname.split('/rest/v1/')[1] ?? ''
    if (resource === 'rpc/get_coin_account') {
      await route.fulfill({ status: 200, json: { balance: 0, lifetime_earned: 0, lifetime_spent: 0 } }); return
    }
    if (request.method() === 'GET' || request.method() === 'HEAD') {
      if (resource === 'profiles') {
        if (!mock.profile) { await route.continue(); return }
        const own = url.searchParams.get('id') === 'eq.' + mock.profile.id
        await route.fulfill({ status: 200, json: own ? mock.profile : [] }); return
      }
      if (resource === 'deal_rooms') {
        mock.reads += 1
        if (mock.holdRead) await mock.holdRead
        if (request.failure()) return
        await route.fulfill(mock.failReads ? { status: 503, json: { message: 'Tranzacțiile nu sunt disponibile temporar.' } } : { status: 200, json: mock.rooms }); return
      }
      if (resource === 'appointments') {
        const rows = mock.rooms.flatMap(room => (room.deal_appointments || []).map(link => ({
          ...link.appointments, id: link.appointment_id, client_id: room.primary_client_id, property_id: room.property_id,
          property_title: room.title, properties: room.properties, agent_id: room.agent_id,
        })))
        const id = url.searchParams.get('id')?.replace(/^eq\./, '')
        await route.fulfill({ status: 200, json: id ? rows.find(row => row.id === id) ?? null : rows }); return
      }
      await route.fulfill({ status: 200, json: [] }); return
    }
    const payload = request.postDataJSON() as Row
    mock.writes.push({ resource, payload })
    const hold = mock.holdWrite
    mock.holdWrite = null
    if (hold) await hold
    if (resource === 'rpc/update_deal_next_step') {
      if (mock.failStep) { await route.fulfill({ status: 503, json: { message: 'Pasul nu a putut fi salvat temporar.' } }); return }
      const room = mock.rooms.find(item => item.id === payload.p_deal_id)
      if (room) Object.assign(room, { stage: payload.p_stage, next_step: payload.p_next_step, next_step_owner_id: payload.p_owner_id, next_step_due_at: payload.p_due_at })
      if (mock.failReadsAfterWrite) mock.failReads = true
      await route.fulfill({ status: 200, json: null }); return
    }
    if (resource === 'rpc/transition_deal_offer') {
      if (mock.failTransition) { await route.fulfill({ status: 503, json: { message: 'Răspunsul ofertei este indisponibil temporar.' } }); return }
      for (const room of mock.rooms) {
        const offer = room.property_offers?.find(item => item.id === payload.p_offer_id)
        if (offer) offer.status = String(payload.p_next_status)
      }
      if (mock.failReadsAfterWrite) mock.failReads = true
      await route.fulfill({ status: 200, json: null }); return
    }
    if (resource === 'property_offers') {
      if (mock.failInsert) { await route.fulfill({ status: 503, json: { message: 'Oferta nu poate fi înregistrată temporar.' } }); return }
      const room = mock.rooms.find(item => item.id === payload.deal_id)
      room?.property_offers?.push({ ...payload, id: 'qa-inserted-' + mock.writes.length, created_at: new Date().toISOString() } as unknown as DealOffer)
      if (mock.failReadsAfterWrite) mock.failReads = true
      await route.fulfill({ status: 201, json: null }); return
    }
    mock.unexpectedWrites.push(resource)
    await route.abort()
  })
  await page.goto('/?page=login')
  await page.getByRole('button', { name: 'Doar necesare', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Doar necesare', exact: true })).toHaveCount(0)
  await page.getByLabel('Email', { exact: true }).fill(accounts[role] ?? '')
  await page.getByLabel('Parola', { exact: true }).fill(process.env.AUTH_SMOKE_PASSWORD!)
  const profileResponse = page.waitForResponse(response => response.url().includes('/rest/v1/profiles?') && response.request().method() === 'GET' && new URL(response.url()).searchParams.get('id')?.startsWith('eq.') === true && response.ok()).catch(() => null)
  await page.getByRole('button', { name: 'Autentifică-te', exact: true }).click()
  try { await expect(page).toHaveURL(/page=dashboard/) }
  catch (error) {
    if (await page.getByLabel('Parola', { exact: true }).isVisible()) await page.getByLabel('Parola', { exact: true }).fill('')
    throw error
  }
  const response = await profileResponse
  if (!response) throw new Error('Demo profile did not load')
  const payload = await response.json()
  mock.profile = (Array.isArray(payload) ? payload[0] : payload) as Row
  mock.rooms = fixtureRooms(String(mock.profile.id), role)
  await page.goto('/?page=deal-room' + (options.context || ''))
  await expect(page.locator('[data-transaction-workspace]')).toBeVisible()
  return mock
}

async function disclose(page: Page, label: string) {
  const summary = page.locator('summary').filter({ hasText: label })
  if (!await summary.evaluate(element => (element.parentElement as HTMLDetailsElement).open)) await summary.click()
}

async function expectGeometry(page: Page, scope: Locator) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  const problems = await scope.evaluate(root => [...root.querySelectorAll<HTMLElement>('button, input:not([type="hidden"]), select, summary')]
    .filter(element => element.getClientRects().length > 0)
    .filter(element => element.getBoundingClientRect().height < 44 || element.scrollWidth > element.clientWidth + 1)
    .map(element => ({ element: element.tagName, label: element.getAttribute('aria-label') || element.textContent?.slice(0, 60), height: element.getBoundingClientRect().height })))
  expect(problems).toEqual([])
}

async function capture(page: Page, path: string) {
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0)
  await page.screenshot({ path, fullPage: true, animations: 'disabled' })
}

async function expectLocalActionError(page: Page, scope: Locator, button: Locator, id: string, captureName: string) {
  const error = scope.locator('#' + id)
  await expect(error).toHaveAttribute('role', 'alert')
  await expect(error).toBeVisible()
  await expect(button).toHaveAttribute('aria-describedby', new RegExp('(?:^| )' + id + '(?: |$)'))
  const errorBounds = await error.boundingBox()
  const buttonBounds = await button.boundingBox()
  expect(errorBounds).not.toBeNull()
  expect(buttonBounds).not.toBeNull()
  const gap = buttonBounds!.y - errorBounds!.y - errorBounds!.height
  expect(gap).toBeGreaterThanOrEqual(0)
  expect(gap).toBeLessThanOrEqual(24)
  await error.evaluate(element => element.scrollIntoView({ block: 'center', behavior: 'instant' }))
  await expect(error).toBeInViewport({ ratio: 1 })
  await expect(button).toBeInViewport({ ratio: 1 })
  await page.screenshot({ path: `tool-results/transactions-${captureName}-local-320.png`, animations: 'disabled' })
}

async function selectRoom(page: Page, key: FixtureKey) {
  await page.locator(`[data-transaction-id="qa-deal-${key}"]`).click()
  await expect(page.getByRole('heading', { name: titles[key], exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: titles[key], exact: true })).toBeFocused()
  await expect(page).toHaveURL(new RegExp('deal=qa-deal-' + key + '(?:&|$)'))
}

test('transaction focus follows explicit navigation without interrupting typing or refreshing on browser history', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT')
  await page.setViewportSize({ width: 320, height: 568 })
  const search = page.getByLabel('Caută o tranzacție', { exact: true })
  await search.fill('garsoniera')
  await expect(search).toBeFocused()
  let releaseList!: () => void
  mock.holdRead = new Promise<void>(resolve => { releaseList = resolve })
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await search.fill('garsonier')
  mock.holdRead = null
  releaseList()
  await expect(page.getByRole('button', { name: 'Actualizează', exact: true })).toBeEnabled()
  await expect(search).toBeFocused()
  await selectRoom(page, 'negotiation')
  await disclose(page, 'Gestionarea tranzacției')
  const action = page.getByLabel('Acțiune', { exact: true })
  let releaseDetail!: () => void
  mock.holdRead = new Promise<void>(resolve => { releaseDetail = resolve })
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await action.fill('Continuă redactarea în timpul actualizării')
  mock.holdRead = null
  releaseDetail()
  await expect(page.getByRole('button', { name: 'Actualizează', exact: true })).toBeEnabled()
  await expect(action).toBeFocused()
  const readsBeforeHistory = mock.reads
  await page.goBack()
  const originalRow = page.locator('[data-transaction-id="qa-deal-negotiation"]')
  await expect(originalRow).toBeFocused()
  await expect(originalRow).toBeInViewport()
  await expect(search).toHaveValue('garsonier')
  await page.goForward()
  await expect(page.getByRole('heading', { name: titles.negotiation, exact: true })).toBeFocused()
  expect(mock.reads).toBe(readsBeforeHistory)
  await disclose(page, 'Gestionarea tranzacției')
  await expect(action).toHaveValue('Continuă redactarea în timpul actualizării')
  const room = mock.rooms.find(item => item.id === 'qa-deal-negotiation')!
  room.stage = 'CLOSED_WON'
  room.status = 'CLOSED'
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tranzacție finalizată', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Toate tranzacțiile', exact: true }).click()
  await expect(originalRow).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Tranzacții', exact: true })).toBeFocused()
  expect(mock.writes).toEqual([])
})

test('transaction offer, decision and staff errors remain beside their actions with drafts available for retry', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT', { context: '&deal=qa-deal-negotiation' })
  await page.setViewportSize({ width: 320, height: 568 })
  await disclose(page, 'Propune o altă ofertă')
  const offerForm = page.getByRole('form', { name: 'Propune o ofertă', exact: true })
  await offerForm.getByLabel('Propune altă sumă (EUR)', { exact: true }).fill('148500')
  await offerForm.getByLabel('Condițiile ofertei (opțional)', { exact: true }).fill('Condiții păstrate după eroare')
  mock.failInsert = true
  const submit = offerForm.getByRole('button', { name: 'Trimite contraoferta', exact: true })
  await submit.click()
  await expectLocalActionError(page, offerForm, submit, 'transaction-offer-error', 'offer-error')
  await expect(offerForm.getByLabel('Propune altă sumă (EUR)', { exact: true })).toHaveValue('148500')
  await expect(offerForm.getByLabel('Condițiile ofertei (opțional)', { exact: true })).toHaveValue('Condiții păstrate după eroare')
  await disclose(page, 'Adaugă o notă la răspuns')
  await page.getByLabel('Notă pentru răspuns (opțional)', { exact: true }).fill('Răspuns păstrat după eroare')
  const decisionGroup = page.getByRole('group', { name: 'Răspunde la ofertă', exact: true })
  const accept = decisionGroup.getByRole('button', { name: 'Acceptă oferta', exact: true })
  mock.failTransition = true
  await accept.click()
  await expectLocalActionError(page, decisionGroup, accept, 'transaction-decision-error', 'decision-error')
  await expect(page.getByLabel('Notă pentru răspuns (opțional)', { exact: true })).toHaveValue('Răspuns păstrat după eroare')
  await disclose(page, 'Gestionarea tranzacției')
  const stepForm = page.getByRole('form', { name: 'Actualizează pasul tranzacției', exact: true })
  await stepForm.getByLabel('Acțiune', { exact: true }).fill('Acțiune păstrată după eroare')
  const save = stepForm.getByRole('button', { name: 'Salvează pasul', exact: true })
  mock.failStep = true
  await save.click()
  await expectLocalActionError(page, stepForm, save, 'transaction-next-error', 'step-error')
  await expect(stepForm.getByLabel('Acțiune', { exact: true })).toHaveValue('Acțiune păstrată după eroare')
  await expectGeometry(page, page.locator('[data-transaction-workspace]'))
  expect(mock.writes.map(write => write.resource)).toEqual(['property_offers', 'rpc/transition_deal_offer', 'rpc/update_deal_next_step'])
  expect(mock.unexpectedWrites).toEqual([])
})

test('transaction list search, sort and filters survive returning from an explicitly selected dossier', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT')
  const rows = page.locator('[data-transaction-id]')
  await expect(rows).toHaveCount(5)
  await expect(rows.first()).toHaveAttribute('data-transaction-id', 'qa-deal-new-offer')
  await page.getByLabel('Ordonează după', { exact: true }).selectOption('property')
  await expect(rows.first()).toHaveAttribute('data-transaction-id', 'qa-deal-contract')
  await page.getByLabel('Caută o tranzacție', { exact: true }).fill('garsoniera')
  await expect(rows).toHaveCount(1)
  await selectRoom(page, 'negotiation')
  await page.getByRole('button', { name: 'Toate tranzacțiile', exact: true }).click()
  await expect(page).not.toHaveURL(/(?:deal|appointment)=/)
  await expect(page.getByLabel('Caută o tranzacție', { exact: true })).toHaveValue('garsoniera')
  await expect(page.getByLabel('Ordonează după', { exact: true })).toHaveValue('property')
  await expect(rows).toHaveCount(1)
  await page.getByLabel('Caută o tranzacție', { exact: true }).fill('Client QA 1')
  await expect(rows).toHaveCount(1)
  await expect(rows).toHaveAttribute('data-transaction-id', 'qa-deal-decision')
  await page.getByLabel('Caută o tranzacție', { exact: true }).fill('')
  await page.getByLabel('Dosare', { exact: true }).selectOption('closed')
  await expect(rows).toHaveCount(1)
  await selectRoom(page, 'closed')
  await expect(page.getByRole('button', { name: /Acceptă oferta|Trimite oferta|Salvează pasul/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'Toate tranzacțiile', exact: true }).click()
  await page.getByLabel('Dosare', { exact: true }).selectOption('all')
  await expect(rows).toHaveCount(6)
  await page.getByLabel('Ordonează după', { exact: true }).selectOption('priority')
  await expect(rows.first()).toHaveAttribute('data-transaction-id', 'qa-deal-negotiation')
  await page.getByLabel('Caută o tranzacție', { exact: true }).fill('nicio-proprietate')
  await expect(page.getByRole('heading', { name: 'Nicio tranzacție în această selecție', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Vezi toate tranzacțiile', exact: true }).click()
  await expect(rows).toHaveCount(6)
  expect(mock.writes).toEqual([])
})

test('transaction links preserve the exact appointment and invalid context never selects another dossier', async ({ page }) => {
  const mock = await openTransactions(page, 'CLIENT', { context: '&deal=qa-deal-viewing&appointment=qa-visit-decision' })
  await expect(page.getByRole('alert').filter({ hasText: 'Dosarul cerut nu este disponibil' })).toBeVisible()
  await expect(page.getByRole('heading', { name: titles.viewing, exact: true })).toHaveCount(0)
  await selectRoom(page, 'viewing')
  await page.setViewportSize({ width: 320, height: 568 })
  await expectGeometry(page, page.locator('[data-transaction-workspace]'))
  await page.getByRole('button', { name: 'Deschide vizionarea', exact: true }).click()
  await expect(page).toHaveURL(/page=vizionarile-mele/)
  await expect(page).toHaveURL(/appointment=qa-visit-viewing(?:&|$)/)
  await page.goto('/?page=deal-room&deal=qa-deal-contract&appointment=qa-visit-contract')
  await expect(page.getByRole('heading', { name: titles.contract, exact: true })).toBeVisible()
  await expectGeometry(page, page.locator('[data-transaction-workspace]'))
  await capture(page, 'tool-results/transactions-contract-320.png')
  await page.getByRole('region', { name: 'Documentele tranzacției', exact: true }).getByRole('button').click()
  await expect(page).toHaveURL(/page=documente/)
  await expect(page).toHaveURL(/deal=qa-deal-contract(?:&|$)/)
  await expect(page).toHaveURL(/appointment=qa-visit-contract(?:&|$)/)
  await expect(page).toHaveURL(/focus=primary(?:&|$)/)
  const contract = mock.rooms.find(room => room.id === 'qa-deal-contract')!
  contract.deal_appointments!.push({ appointment_id: 'qa-visit-contract-second', appointments: {
    id: 'qa-visit-contract-second', requested_at: '2026-09-02T08:00:00Z', start_at: '2026-09-03T08:00:00Z',
    status: 'COMPLETED', would_proceed: true, client_name: 'Client QA 3',
  } })
  await page.goto('/?page=deal-room&deal=qa-deal-contract')
  const documents = page.getByRole('region', { name: 'Documentele tranzacției', exact: true }).getByRole('button')
  await expect(documents).toBeDisabled()
  await page.getByLabel('Vizionarea din acest dosar', { exact: true }).selectOption('qa-visit-contract-second')
  await documents.click()
  await expect(page).toHaveURL(/appointment=qa-visit-contract-second(?:&|$)/)
  await expect(page).toHaveURL(/deal=qa-deal-contract(?:&|$)/)
  expect(mock.writes).toEqual([])
  expect(mock.unexpectedWrites).toEqual([])
})

test('transaction drafts stay with their dossier while opening documents and returning with browser Back', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT', { context: '&deal=qa-deal-negotiation&appointment=qa-visit-negotiation' })
  await disclose(page, 'Gestionarea tranzacției')
  await page.getByLabel('Acțiune', { exact: true }).fill('Schiță păstrată după verificarea documentelor')
  await disclose(page, 'Propune o altă ofertă')
  await page.getByLabel('Propune altă sumă (EUR)', { exact: true }).fill('148000')
  await page.getByLabel('Condițiile ofertei (opțional)', { exact: true }).fill('Condiții încă în lucru')
  await disclose(page, 'Documente')
  await page.getByRole('button', { name: 'Consultă documentele', exact: true }).click()
  await expect(page).toHaveURL(/page=documente/)
  await expect(page.locator('[data-transaction-account-workspace]')).toBeHidden()
  await page.goBack()
  await expect(page.getByRole('heading', { name: titles.negotiation, exact: true })).toBeVisible()
  await disclose(page, 'Gestionarea tranzacției')
  await expect(page.getByLabel('Acțiune', { exact: true })).toHaveValue('Schiță păstrată după verificarea documentelor')
  await disclose(page, 'Propune o altă ofertă')
  await expect(page.getByLabel('Propune altă sumă (EUR)', { exact: true })).toHaveValue('148000')
  await expect(page.getByLabel('Condițiile ofertei (opțional)', { exact: true })).toHaveValue('Condiții încă în lucru')
  expect(mock.writes).toEqual([])
  expect(mock.unexpectedWrites).toEqual([])
})

test('staff step drafts survive refresh, failure and switching; local deadlines preserve unedited ISO precision', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT', { context: '&deal=qa-deal-negotiation' })
  await disclose(page, 'Gestionarea tranzacției')
  const action = page.getByLabel('Acțiune', { exact: true })
  const due = page.getByLabel('Termen (ora locală)', { exact: true })
  const save = page.getByRole('button', { name: 'Salvează pasul', exact: true })
  await expect(due).toHaveValue('2026-10-01T12:45')
  await expect(save).toBeDisabled()
  await action.fill('Negociază condițiile finale')
  const room = mock.rooms.find(item => item.id === 'qa-deal-negotiation')!
  room.next_step = 'Text actualizat între timp de alt agent'
  room.next_step_owner_id = 'qa-owner'
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(action).toHaveValue('Negociază condițiile finale')
  await expect(page.getByLabel('Responsabil', { exact: true })).toHaveValue('qa-owner')
  mock.failReads = true
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Nu am putut actualiza tranzacțiile' })).toBeVisible()
  await expect(action).toHaveValue('Negociază condițiile finale')
  await expect(save).toBeDisabled()
  await page.getByRole('button', { name: 'Toate tranzacțiile', exact: true }).click()
  await selectRoom(page, 'viewing')
  await disclose(page, 'Gestionarea tranzacției')
  await expect(action).toHaveValue('Discută pașii cu clientul')
  await page.getByRole('button', { name: 'Toate tranzacțiile', exact: true }).click()
  await selectRoom(page, 'negotiation')
  await disclose(page, 'Gestionarea tranzacției')
  await expect(action).toHaveValue('Negociază condițiile finale')
  mock.failReads = false
  await page.getByRole('button', { name: 'Reîncearcă actualizarea', exact: true }).click()
  mock.failStep = true
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Modificarea nu a putut fi salvată' })).toBeVisible()
  await expect(action).toHaveValue('Negociază condițiile finale')
  await page.setViewportSize({ width: 320, height: 568 })
  await expectGeometry(page, page.locator('[data-transaction-workspace]'))
  await expect(page.getByRole('button', { name: 'Scroll inapoi sus', exact: true })).toHaveCount(0)
  const backToTop = page.getByRole('button', { name: 'Înapoi sus', exact: true })
  await backToTop.scrollIntoViewIfNeeded()
  const buttonBounds = await backToTop.boundingBox()
  expect(buttonBounds).not.toBeNull()
  // The Next development indicator overlaps the left side at the page bottom.
  // Keep a real, hit-tested click on the control's unobstructed right side.
  await backToTop.click({ position: { x: buttonBounds!.width - 4, y: buttonBounds!.height / 2 } })
  const heading = page.getByRole('heading', { name: titles.negotiation, exact: true })
  await expect(heading).toBeFocused()
  await expect(heading).toBeInViewport({ ratio: 1 })
  await expect(action).toHaveValue('Negociază condițiile finale')
  await capture(page, 'tool-results/transactions-step-error-320.png')
  mock.failStep = false
  let release!: () => void
  mock.holdWrite = new Promise<void>(resolve => { release = resolve })
  const stepForm = action.locator('xpath=ancestor::form')
  await stepForm.evaluate(form => { (form as HTMLFormElement).requestSubmit(); (form as HTMLFormElement).requestSubmit() })
  await expect(page.getByRole('button', { name: 'Se salvează…', exact: true })).toBeDisabled()
  await expect.poll(() => mock.writes.length).toBe(2)
  release()
  await expect(save).toBeDisabled()
  expect(mock.writes[1]).toEqual({ resource: 'rpc/update_deal_next_step', payload: {
    p_deal_id: 'qa-deal-negotiation', p_stage: 'OFFER', p_next_step: 'Negociază condițiile finale', p_owner_id: 'qa-owner', p_due_at: deadline,
  } })
  await due.fill('2026-10-02T14:30')
  await save.click()
  await expect.poll(() => mock.writes.length).toBe(3)
  expect(mock.writes[2]?.payload.p_due_at).toBe('2026-10-02T11:30:00.000Z')
  await expect(save).toBeDisabled()
  expect(mock.unexpectedWrites).toEqual([])
})

test('a saved counteroffer with a failed parent transition cannot be submitted twice while readback is unavailable', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT', { context: '&deal=qa-deal-negotiation' })
  await disclose(page, 'Propune o altă ofertă')
  await page.getByLabel('Propune altă sumă (EUR)', { exact: true }).fill('147500')
  await page.getByLabel('Condițiile ofertei (opțional)', { exact: true }).fill('Predare în 30 de zile')
  mock.failTransition = true
  mock.failReadsAfterWrite = true
  let release!: () => void
  mock.holdWrite = new Promise<void>(resolve => { release = resolve })
  const offerForm = page.getByLabel('Propune altă sumă (EUR)', { exact: true }).locator('xpath=ancestor::form')
  await offerForm.evaluate(form => { (form as HTMLFormElement).requestSubmit(); (form as HTMLFormElement).requestSubmit() })
  await expect(page.getByRole('button', { name: 'Se trimite…', exact: true })).toBeDisabled()
  await expect.poll(() => mock.writes.length).toBe(1)
  release()
  await expect(page.getByRole('alert').filter({ hasText: 'Oferta nouă este salvată' })).toBeVisible()
  await expect(page.getByRole('alert').filter({ hasText: 'Nu am putut actualiza tranzacțiile' })).toBeVisible()
  const submit = page.getByRole('button', { name: 'Trimite contraoferta', exact: true })
  await expect(submit).toBeDisabled()
  expect(mock.writes.filter(write => write.resource === 'property_offers')).toHaveLength(1)
  expect(mock.writes[0]?.payload).toMatchObject({
    deal_id: 'qa-deal-negotiation', user_id: 'qa-client', client_name: 'Client QA 2', client_email: 'client@example.test',
    created_by: mock.profile!.id, offer_price: 147500, offer_kind: 'COUNTER_OFFER', parent_offer_id: 'qa-offer-negotiation',
  })
  await page.setViewportSize({ width: 320, height: 568 })
  await expectGeometry(page, page.locator('[data-transaction-workspace]'))
  await capture(page, 'tool-results/transactions-offer-reconciliation-320.png')
  mock.failReads = false
  mock.failReadsAfterWrite = false
  mock.failTransition = false
  await page.getByRole('button', { name: 'Verifică starea ofertelor', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Acceptă oferta', exact: true })).toBeEnabled()
  await expect(submit).toHaveCount(0)
  await expect(page.getByRole('alert').filter({ hasText: 'Oferta nouă este salvată' })).toBeVisible()
  mock.rooms.find(room => room.id === 'qa-deal-negotiation')!.property_offers!.find(offer => offer.id === 'qa-offer-negotiation')!.status = 'COUNTERED'
  await page.getByRole('button', { name: 'Verifică starea ofertelor', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Oferta nouă este salvată' })).toHaveCount(0)
  expect(mock.writes.filter(write => write.resource === 'property_offers')).toHaveLength(1)
  expect(mock.unexpectedWrites).toEqual([])
})

test('an unrelated agent participant cannot manage or respond on behalf of the assigned transaction parties', async ({ page }) => {
  const mock = await openTransactions(page, 'AGENT')
  const room = mock.rooms.find(item => item.id === 'qa-deal-negotiation')!
  room.agent_id = 'qa-other-agent'
  room.deal_participants!.find(person => person.profile_id === mock.profile!.id)!.participant_role = 'GUARANTOR'
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await selectRoom(page, 'negotiation')
  await expect(page.getByRole('button', { name: /Acceptă oferta|Respinge|Retrage oferta|Trimite contraoferta/ })).toHaveCount(0)
  await expect(page.locator('summary').filter({ hasText: 'Gestionarea tranzacției' })).toHaveCount(0)
  await expect(page.locator('summary').filter({ hasText: 'Propune o altă ofertă' })).toHaveCount(0)
  expect(mock.writes).toEqual([])
})

test.use({ timezoneId: 'Europe/Chisinau' })

for (const role of ['CLIENT', 'OWNER', 'AGENT', 'ADMIN']) {
  test(role + ' transactions preserve role actions and readable responsive layouts', async ({ page }) => {
    const mock = await openTransactions(page, role)
    await expect(page.getByRole('heading', { name: 'Tranzacții', exact: true })).toBeVisible()
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 })
      await expectGeometry(page, page.locator('[data-transaction-workspace]'))
      if (role === 'CLIENT' || role === 'AGENT') await capture(page, `tool-results/transactions-list-${role.toLowerCase()}-${width}.png`)
    }
    await selectRoom(page, 'negotiation')
    const staff = role === 'AGENT' || role === 'ADMIN'
    await expect(page.getByRole('button', { name: 'Acceptă oferta', exact: true })).toHaveCount(role === 'CLIENT' ? 0 : 1)
    await expect(page.getByRole('button', { name: 'Retrage oferta', exact: true })).toHaveCount(role === 'CLIENT' ? 1 : 0)
    await expect(page.locator('summary').filter({ hasText: 'Gestionarea tranzacției' })).toHaveCount(staff ? 1 : 0)
    if (role !== 'CLIENT') await disclose(page, 'Propune o altă ofertă')
    if (staff) await disclose(page, 'Gestionarea tranzacției')
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 })
      await expectGeometry(page, page.locator('[data-transaction-workspace]'))
      if (role === 'CLIENT' || role === 'AGENT') await capture(page, `tool-results/transactions-detail-${role.toLowerCase()}-${width}.png`)
    }
    expect(mock.writes).toEqual([])
    expect(mock.unexpectedWrites).toEqual([])
  })
}
