import { test, expect, type Page, type Locator } from '@playwright/test'

const accounts: Record<string, string> = JSON.parse(process.env.AUTH_SMOKE_ACCOUNTS || '{}')
type Row = Record<string, unknown>

async function expectUsableDialog(page: Page, dialog: Locator) {
  await expect(dialog).toBeVisible()
  await expect.poll(() => dialog.evaluate(element => {
    const rect = element.getBoundingClientRect()
    return rect.left >= 0 && rect.right <= innerWidth && rect.top >= 0 && rect.bottom <= innerHeight
      && [...element.querySelectorAll<HTMLElement>('*'), element as HTMLElement].every(child => child.scrollWidth <= child.clientWidth + 1)
  })).toBe(true)
  for (const button of await dialog.locator('[data-slot="dialog-footer"] button').or(dialog.getByRole('button', { name: /^Închide/ })).all()) {
    await expect.poll(() => button.evaluate(element => {
      const rect = element.getBoundingClientRect()
      const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
      return rect.height >= 44 && rect.top >= 0 && rect.bottom <= innerHeight && Boolean(hit && element.contains(hit))
    })).toBe(true)
  }
  await expect(dialog.getByRole('heading')).toBeInViewport({ ratio: 1 })
}

async function openViewings(page: Page, role = 'CLIENT', options: { failVisits?: boolean; failDeals?: boolean; holdDeals?: Promise<void> } = {}) {
  test.skip(!accounts[role] || !process.env.AUTH_SMOKE_PASSWORD, 'Dedicated demo credentials required.')
  await page.goto('/?page=login')
  await page.getByLabel('Email', { exact: true }).fill(accounts[role] ?? '')
  await page.getByLabel('Parola', { exact: true }).fill(process.env.AUTH_SMOKE_PASSWORD!)
  const profileResponse = page.waitForResponse(response => response.url().includes('/rest/v1/profiles?') && response.request().method() === 'GET' && response.ok()).catch(() => null)
  await page.getByRole('button', { name: 'Autentifică-te', exact: true }).click()
  try { await expect(page).toHaveURL(/page=dashboard/) }
  catch (error) {
    if (await page.getByLabel('Parola', { exact: true }).isVisible()) await page.getByLabel('Parola', { exact: true }).fill('')
    throw error
  }
  const response = await profileResponse
  if (!response) throw new Error('Demo profile did not load')
  const payload = await response.json()
  const userId = (Array.isArray(payload) ? payload[0] : payload).id as string
  const clientId = role === 'CLIENT' ? userId : 'qa-client'
  const now = await page.evaluate(() => Date.now())
  const rows: Row[] = [
    ['qa-pending', 'PENDING', 'Apartament ' + 'Spațios'.repeat(12), null, null],
    ['qa-confirmed', 'CONFIRMED', 'Apartament Confirmat', null, null],
    ['qa-checked-in', 'CHECKED_IN', 'Apartament În vizită', null, null],
    ['qa-feedback', 'COMPLETED', 'Apartament Fără stele', null, 'Ferestre luminoase, fără evaluare numerică.'],
    ['qa-offer', 'COMPLETED', 'Apartament Cu ofertă', true, null],
    ['qa-closed', 'COMPLETED', 'Apartament Încheiat', true, null],
    ['qa-declined', 'COMPLETED', 'Apartament Refuzat', false, null],
    ['qa-no-show', 'NO_SHOW', 'Apartament Neprezentare', null, null],
    ['qa-cancelled', 'CANCELLED_BY_CLIENT', 'Apartament Anulat', null, null],
  ].map(([id, status, title, decision, feedback], index) => ({
    id, status, property_title: title, would_proceed: decision, feedback, rating: null,
    client_id: clientId, client_name: 'Client QA ' + index, client_email: 'qa@example.test',
    property_id: null, property_reference: 'qa-property-' + index, staff_reference: 'qa-agent',
    staff_name: 'Agent QA', agent_id: role === 'AGENT' ? userId : 'qa-agent',
    properties: { title, owner_id: role === 'OWNER' ? userId : 'qa-owner' },
    start_at: new Date(now - 10 * 60_000).toISOString(), end_at: new Date(now + 50 * 60_000).toISOString(), requested_at: '2026-08-31T12:00:00Z',
    created_at: '2026-08-31T12:00:00Z', updated_at: '2026-09-01T10:00:00Z',
    notes: 'Notă de programare păstrată', attendance_grace_minutes: 15,
  }))
  const rooms: Row[] = [
    { id: 'qa-deal-offer', stage: 'OFFER', status: 'ACTIVE', title: 'Dosar cu ofertă', primary_client_id: clientId, owner_id: 'qa-owner', agent_id: 'qa-agent',
      deal_appointments: [{ appointment_id: 'qa-offer', appointments: { status: 'COMPLETED', would_proceed: true, requested_at: '2026-09-01T08:00:00Z' } }], property_offers: [], deal_document_requirements: [] },
    { id: 'qa-deal-closed', stage: 'CLOSED_LOST', status: 'CLOSED', title: 'Dosar închis',
      deal_appointments: [{ appointment_id: 'qa-closed' }], property_offers: [], deal_document_requirements: [] },
  ]
  const mock = {
    rows, rooms, writes: [] as { id: string; payload: Row }[], failVisits: options.failVisits ?? false,
    failDeals: options.failDeals ?? false, failWrite: false, holdWrites: null as Promise<void> | null,
    holdVisits: null as Promise<void> | null, holdDeals: options.holdDeals ?? null,
  }
  // Synthetic read models and intercepted writes: no real appointments are changed.
  await page.route('**/rest/v1/appointments?*', async route => {
    const request = route.request()
    const id = new URL(request.url()).searchParams.get('id')?.replace(/^eq\./, '')
    if (request.method() === 'GET') {
      if (mock.holdVisits) await mock.holdVisits
      if (request.failure()) return
      if (mock.failVisits) await route.fulfill({ status: 503, json: { message: 'Appointments unavailable' } })
      else await route.fulfill({ status: 200, json: id ? rows.find(row => row.id === id) ?? null : rows })
    } else if (request.method() === 'PATCH') {
      const patch = request.postDataJSON() as Row
      mock.writes.push({ id: id || '', payload: patch })
      const hold = mock.holdWrites
      mock.holdWrites = null
      if (hold) await hold
      const row = rows.find(item => item.id === id)
      if (mock.failWrite) await route.fulfill({ status: 503, json: { message: 'Actualizarea este indisponibilă temporar.' } })
      else if (!row) await route.fulfill({ status: 200, json: null })
      else { Object.assign(row, patch); await route.fulfill({ status: 200, json: { id: row.id } }) }
    } else await route.abort()
  })
  await page.route('**/rest/v1/deal_rooms?*', async route => {
    if (route.request().method() !== 'GET') { await route.abort(); return }
    if (mock.holdDeals) await mock.holdDeals
    if (route.request().failure()) return
    if (mock.failDeals) await route.fulfill({ status: 503, json: { message: 'Transactions unavailable' } })
    else await route.fulfill({ status: 200, json: rooms })
  })
  await page.goto('/?page=vizionarile-mele')
  await expect(page.getByRole('heading', { name: role === 'AGENT' || role === 'ADMIN' ? 'Agenda vizionărilor' : 'Vizionările mele', exact: true })).toBeVisible()
  const cookies = page.getByRole('button', { name: 'Doar necesare', exact: true })
  if (await cookies.isVisible()) await cookies.click()
  return mock
}

for (const role of ['CLIENT', 'OWNER', 'AGENT', 'ADMIN']) {
  test(role + ' viewing stages preserve role actions and readable responsive layouts', async ({ page }) => {
    const mock = await openViewings(page, role)
    await expect(page.getByRole('button', { name: 'Actualizează', exact: true })).toBeEnabled()
    const staff = role === 'AGENT' || role === 'ADMIN'
    const pending = page.locator('#viewing-qa-pending')
    await expect(pending.getByRole('button', { name: 'Confirmă programarea', exact: true })).toHaveCount(staff ? 1 : 0)
    await expect(pending.getByRole('button', { name: 'Reprogramează', exact: true })).toHaveCount(role === 'CLIENT' ? 1 : 0)
    if (staff) await expect(pending.getByText('Client: Client QA 0', { exact: true })).toBeVisible()
    await expect(page.locator('#viewing-qa-checked-in').getByRole('button', { name: /Mai multe acțiuni/ })).toHaveCount(staff ? 1 : 0)
    await page.getByRole('tab', { name: /^Programări/ }).focus()
    await page.keyboard.press('ArrowRight')
    await expect(page.getByRole('tab', { name: /^După vizită/ })).toHaveAttribute('aria-selected', 'true')
    for (const width of [1280, 390, 320]) {
      await page.setViewportSize({ width, height: width === 320 ? 568 : 900 })
      for (const [label, count] of [['Programări', 3], ['După vizită', 2], ['Istoric', 4]] as const) {
        await page.getByRole('tab', { name: new RegExp('^' + label) }).click()
        await expect(page.getByRole('tabpanel').locator('div[id^="viewing-"]')).toHaveCount(count)
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      await page.getByRole('tab', { name: /^Programări/ }).click()
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
      if (role === 'CLIENT' || role === 'AGENT') await page.screenshot({ path: 'tool-results/viewings-' + role.toLowerCase() + '-' + width + '.png', fullPage: true, animations: 'disabled' })
    }
    await page.getByRole('tab', { name: /^După vizită/ }).click()
    await page.locator('#viewing-qa-feedback summary').click()
    await expect(page.getByText('Ferestre luminoase, fără evaluare numerică.', { exact: true })).toBeVisible()
    await expect(page.locator('#viewing-qa-feedback summary')).toHaveText('Feedbackul vizitei')
    await page.getByLabel('Caută o vizionare', { exact: true }).fill('nu-există')
    await expect(page.getByRole('heading', { name: 'Nicio vizionare pentru aceste filtre', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Resetează filtrele', exact: true }).click()
    await expect(page.getByRole('tabpanel').locator('div[id^="viewing-"]')).toHaveCount(2)
    await page.locator('#viewing-qa-offer').getByRole('button', { name: 'Continuă în tranzacție', exact: true }).click()
    await expect(page).toHaveURL(/page=deal-room/)
    await expect(page).toHaveURL(/deal=qa-deal-offer/)
    await expect(page).toHaveURL(/appointment=qa-offer/)
    expect(mock.writes).toEqual([])
  })
}

test('viewing load failures preserve real empty-state distinctions, rows, filters and context recovery', async ({ page }) => {
  const mock = await openViewings(page, 'CLIENT', { failVisits: true })
  await expect(page.getByRole('alert').filter({ hasText: 'Vizionările nu au putut fi încărcate' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Nu există programări active', exact: true })).toHaveCount(0)
  mock.failVisits = false
  await page.getByRole('button', { name: 'Încearcă din nou', exact: true }).click()
  await expect(page.locator('#viewing-qa-pending')).toBeVisible()
  await page.getByLabel('Caută o vizionare', { exact: true }).fill('confirmat')
  mock.failVisits = true
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'ultimele date încărcate' })).toBeVisible()
  await expect(page.locator('#viewing-qa-confirmed')).toBeVisible()
  await expect(page.getByLabel('Caută o vizionare', { exact: true })).toHaveValue('confirmat')
  mock.failVisits = false
  mock.failDeals = true
  await page.getByRole('button', { name: 'Încearcă din nou', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Informațiile tranzacțiilor' })).toBeVisible()
  await page.getByLabel('Caută o vizionare', { exact: true }).fill('')
  await page.getByRole('tab', { name: /^După vizită/ }).click()
  await expect(page.locator('#viewing-qa-offer').getByRole('button', { name: 'Deschide dosarul vizitei', exact: true })).toBeVisible()
  await expect(page.locator('#viewing-qa-offer').getByRole('button', { name: 'Continuă în tranzacție', exact: true })).toHaveCount(0)
  mock.failDeals = false
  await page.getByRole('button', { name: 'Reîncarcă tranzacțiile', exact: true }).click()
  await expect(page.locator('#viewing-qa-offer').getByRole('button', { name: 'Continuă în tranzacție', exact: true })).toBeVisible()
  await page.goto('/?page=vizionarile-mele&appointment=missing-qa-visit')
  await expect(page.getByRole('heading', { name: 'Vizionarea nu este disponibilă', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Vezi toate vizionările', exact: true }).first().click()
  await expect(page).not.toHaveURL(/appointment=/)
  await expect(page.locator('#viewing-qa-pending')).toBeVisible()
})

test('agency actions prevent duplicate requests and cancellation identifies the exact viewing', async ({ page }) => {
  const mock = await openViewings(page, 'AGENT')
  const pending = page.locator('#viewing-qa-pending')
  let release!: () => void
  mock.holdWrites = new Promise<void>(resolve => { release = resolve })
  await pending.getByRole('button', { name: 'Confirmă programarea', exact: true }).click()
  await expect(pending.getByRole('button', { name: 'Se actualizează…', exact: true })).toBeDisabled()
  await pending.getByRole('button', { name: 'Se actualizează…', exact: true }).evaluate(button => (button as HTMLButtonElement).click())
  expect(mock.writes).toHaveLength(1)
  release()
  await expect(pending.getByRole('button', { name: 'Clientul este prezent', exact: true })).toBeEnabled()
  await pending.getByRole('button', { name: /Mai multe acțiuni/ }).click()
  await page.getByRole('menuitem', { name: 'Anulează din partea agenției', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(page.getByText('Programarea a fost confirmată.', { exact: true })).not.toBeVisible()
  await expect(dialog.getByText('Client: Client QA 0', { exact: true })).toBeVisible()
  await expect(dialog.getByText(mock.rows[0]?.property_title as string, { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.getByLabel(/Motiv/).fill('Indisponibilitate proprietate')
  mock.failWrite = true
  await dialog.getByRole('button', { name: 'Confirmă anularea', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(page.getByLabel(/Motiv/)).toHaveValue('Indisponibilitate proprietate')
  await expectUsableDialog(page, dialog)
  await dialog.getByRole('alert').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'tool-results/viewings-cancel-320.png', animations: 'disabled' })
  mock.failWrite = false
  await dialog.getByRole('button', { name: 'Confirmă anularea', exact: true }).click()
  await expect(dialog).toHaveCount(0)
  await page.getByRole('tab', { name: /^Istoric/ }).click()
  await expect(pending).toBeVisible()
  expect(mock.writes.map(write => write.payload.status)).toEqual(['CONFIRMED', 'CANCELLED_BY_AGENT', 'CANCELLED_BY_AGENT'])
})

test('feedback failure retains an unrated comment and success never overwrites booking notes', async ({ page }) => {
  const mock = await openViewings(page)
  await page.getByRole('tab', { name: /^După vizită/ }).click()
  await page.locator('#viewing-qa-feedback').getByRole('button', { name: 'Înregistrează decizia', exact: true }).click()
  await page.setViewportSize({ width: 320, height: 568 })
  await page.getByLabel('Da, vreau să discut oferta', { exact: true }).check()
  await page.getByText('Feedback (opțional)', { exact: true }).click()
  await page.getByLabel('Comentariu', { exact: true }).fill('  Luminos și liniștit  ')
  mock.failWrite = true
  await page.getByRole('button', { name: 'Salvează decizia', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await expect(page.getByLabel('Comentariu', { exact: true })).toHaveValue('  Luminos și liniștit  ')
  await expectUsableDialog(page, page.getByRole('dialog'))
  await page.getByRole('dialog').getByRole('alert').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'tool-results/viewings-feedback-320.png', animations: 'disabled' })
  mock.failWrite = false
  await page.getByRole('button', { name: 'Salvează decizia', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.locator('#viewing-qa-feedback summary').click()
  await expect(page.getByText('Luminos și liniștit', { exact: true })).toBeVisible()
  expect(mock.writes.map(write => write.payload)).toEqual([
    { rating: null, feedback: 'Luminos și liniștit', would_proceed: true, updated_at: expect.any(String) },
    { rating: null, feedback: 'Luminos și liniștit', would_proceed: true, updated_at: expect.any(String) },
  ])
  expect(mock.rows.find(row => row.id === 'qa-feedback')!.notes).toBe('Notă de programare păstrată')
})

test('stalled reads time out and retry without blocking loaded appointments indefinitely', async ({ page }) => {
  await page.clock.install()
  let releaseDeals!: () => void
  const holdDeals = new Promise<void>(resolve => { releaseDeals = resolve })
  const mock = await openViewings(page, 'AGENT', { holdDeals })
  await expect(page.locator('#viewing-qa-pending')).toBeVisible()
  await page.clock.fastForward(12_100)
  await expect(page.getByRole('alert').filter({ hasText: 'Tranzacțiile nu au răspuns la timp' })).toBeVisible()
  mock.holdDeals = null
  releaseDeals()
  await page.getByRole('button', { name: 'Reîncarcă tranzacțiile', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Actualizează', exact: true })).toBeEnabled()
  let releaseVisits!: () => void
  mock.holdVisits = new Promise<void>(resolve => { releaseVisits = resolve })
  const pending = page.locator('#viewing-qa-pending')
  await pending.getByRole('button', { name: 'Confirmă programarea', exact: true }).click()
  await expect(pending.getByRole('button', { name: 'Se actualizează…', exact: true })).toBeDisabled()
  await page.clock.fastForward(12_100)
  await expect(page.getByRole('alert').filter({ hasText: 'Vizionările nu au răspuns la timp' })).toBeVisible()
  await expect(pending.getByRole('button', { name: 'Clientul este prezent', exact: true })).toBeEnabled()
  mock.holdVisits = null
  releaseVisits()
  await page.getByRole('button', { name: 'Încearcă din nou', exact: true }).click()
  await expect(page.getByRole('alert').filter({ hasText: 'Vizionările nu au răspuns la timp' })).toHaveCount(0)
})

test('check-in respects opening time and a zero-minute grace period as the clock changes', async ({ page }) => {
  await page.clock.install()
  const mock = await openViewings(page, 'AGENT')
  const now = await page.evaluate(() => Date.now())
  Object.assign(mock.rows.find(row => row.id === 'qa-confirmed')!, {
    start_at: new Date(now + 30 * 60_000 + 10_000).toISOString(), end_at: new Date(now + 90 * 60_000).toISOString(), attendance_grace_minutes: 0,
  })
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  const card = page.locator('#viewing-qa-confirmed')
  const checkIn = card.getByRole('button', { name: 'Clientul este prezent', exact: true })
  await expect(checkIn).toBeDisabled()
  await expect(card.getByText('Prezența poate fi confirmată începând cu 30 de minute înainte de vizită.', { exact: true })).toBeVisible()
  await page.clock.fastForward(11_000)
  await expect(checkIn).toBeEnabled()
  // Move the fixture near closing, keeping virtual jumps short enough that the
  // independent real Supabase login does not expire during this UI timing test.
  const closingNow = await page.evaluate(() => Date.now())
  Object.assign(mock.rows.find(row => row.id === 'qa-confirmed')!, {
    start_at: new Date(closingNow - 60 * 60_000).toISOString(), end_at: new Date(closingNow + 10_000).toISOString(),
  })
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(checkIn).toBeEnabled()
  await expect(page.getByRole('button', { name: 'Actualizează', exact: true })).toBeEnabled()
  await page.clock.fastForward(11_000)
  await expect(checkIn).toBeDisabled()
  await expect(card.getByText(/Intervalul și perioada de grație au expirat/)).toBeVisible()
  await card.getByRole('button', { name: /Mai multe acțiuni/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Consemnează neprezentarea', exact: true })).toBeEnabled()
  await page.keyboard.press('Escape')
  mock.rows.find(row => row.id === 'qa-confirmed')!.end_at = null
  await page.getByRole('button', { name: 'Actualizează', exact: true }).click()
  await expect(checkIn).toBeDisabled()
  await expect(card.getByText('Intervalul vizitei nu este disponibil. Actualizează programările.', { exact: true })).toBeVisible()
  await card.getByRole('button', { name: /Mai multe acțiuni/ }).click()
  await expect(page.getByRole('menuitem', { name: 'Neprezentare — interval indisponibil', exact: true })).toBeDisabled()
  expect(mock.writes).toEqual([])
})

test('rescheduling explains cancellation, fits a small screen and only navigates after a successful write', async ({ page }) => {
  const mock = await openViewings(page)
  await page.setViewportSize({ width: 320, height: 568 })
  const card = page.locator('#viewing-qa-pending')
  await card.getByRole('button', { name: 'Reprogramează', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/Programarea actuală va fi anulată/)).toBeVisible()
  await expectUsableDialog(page, dialog)
  await dialog.getByRole('button', { name: 'Păstrează programarea', exact: true }).click()
  expect(mock.writes).toEqual([])
  await card.getByRole('button', { name: 'Reprogramează', exact: true }).click()
  mock.failWrite = true
  await dialog.getByRole('button', { name: 'Anulează și alege o altă dată', exact: true }).click()
  await expect(dialog.getByRole('alert')).toBeVisible()
  await expect(page).toHaveURL(/page=vizionarile-mele/)
  expect(mock.rows[0]?.status).toBe('PENDING')
  await expectUsableDialog(page, dialog)
  await dialog.getByRole('alert').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'tool-results/viewings-reschedule-320.png', animations: 'disabled' })
  mock.failWrite = false
  await dialog.getByRole('button', { name: 'Anulează și alege o altă dată', exact: true }).click()
  await expect(page).toHaveURL(/page=programare-vizionare/)
  expect(mock.rows[0]?.status).toBe('CANCELLED_BY_CLIENT')
  expect(mock.writes).toHaveLength(2)
})
