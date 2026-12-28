import { test, expect, type Page } from '@playwright/test'

const accounts: Record<string, string> = JSON.parse(process.env.AUTH_SMOKE_ACCOUNTS || '{}')
const destinations: Record<string, string[]> = {
  CLIENT: ['dashboard', 'programare-vizionare', 'vizionarile-mele', 'deal-room', 'documente', 'monede'],
  OWNER: ['dashboard', 'proprietatile-mele', 'owner-dashboard', 'vizionarile-mele', 'deal-room', 'documente', 'monede'],
  AGENT: ['dashboard', 'crm', 'adauga-proprietate', 'vizionarile-mele', 'deal-room', 'documente', 'disponibilitate-staff', 'monede'],
  ADMIN: ['admin', 'dashboard', 'crm', 'proprietatile-mele', 'owner-dashboard', 'adauga-proprietate', 'vizionarile-mele', 'deal-room', 'documente', 'disponibilitate-staff', 'monede'],
}

async function openProfile(page: Page, role = 'CLIENT') {
  test.skip(!accounts[role] || !process.env.AUTH_SMOKE_PASSWORD, 'Provide dedicated demo credentials.')
  await page.goto('/?page=login')
  await page.getByLabel('Email', { exact: true }).fill(accounts[role] ?? '')
  await page.getByLabel('Parola', { exact: true }).fill(process.env.AUTH_SMOKE_PASSWORD!)
  const profileResponse = page.waitForResponse(response => response.url().includes('/rest/v1/profiles?') && response.request().method() === 'GET' && new URL(response.url()).searchParams.get('id')?.startsWith('eq.') === true && response.ok())
  await page.getByRole('button', { name: 'Autentifică-te', exact: true }).click()
  await expect(page).toHaveURL(/page=dashboard/)
  const body = await (await profileResponse).json()
  const record: Record<string, unknown> = Array.isArray(body) ? body[0] : body
  const mock = { record, writes: [] as Record<string, unknown>[], failNext: false, failReads: false, holdNext: null as Promise<void> | null }
  // Authentication is read-only; profile writes and subsequent readback are simulated.
  await page.route('**/rest/v1/profiles?*', async route => {
    const request = route.request()
    const ownProfile = new URL(request.url()).searchParams.get('id') === `eq.${record.id}`
    if (request.method() === 'PATCH') {
      if (!ownProfile) { await route.abort(); return }
      const patch = request.postDataJSON() as Record<string, unknown>
      mock.writes.push(patch)
      if (mock.failNext) { mock.failNext = false; await route.fulfill({ status: 503, json: { message: 'Temporarily unavailable' } }); return }
      const held = mock.holdNext
      mock.holdNext = null
      if (held) await held
      Object.assign(record, patch)
      await route.fulfill({ status: 200, json: record })
    } else if (request.method() === 'GET' && ownProfile) {
      if (mock.failReads) await route.fulfill({ status: 503, json: { message: 'Verification unavailable' } })
      else await route.fulfill({ status: 200, json: record })
    }
    else if (request.method() === 'GET' || request.method() === 'HEAD') await route.continue()
    else await route.abort()
  })
  await page.goto('/?page=profil')
  await expect(page.getByRole('heading', { name: 'Profilul meu', exact: true })).toBeVisible()
  const cookies = page.getByRole('button', { name: 'Doar necesare', exact: true })
  if (await cookies.isVisible()) await cookies.click()
  return mock
}

async function openProfileNavigation(page: Page) {
  const summary = page.locator('#profile-navigation-title')
  if (!await summary.evaluate(element => (element.parentElement as HTMLDetailsElement).open)) await summary.click()
  return page.getByRole('navigation', { name: 'Navigare din profil', exact: true })
}

async function logout(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.getByRole('button', { name: 'Meniu utilizator', exact: true }).click()
  await page.getByRole('menuitem', { name: 'Deconectare', exact: true }).click()
  await expect(page.getByRole('banner').getByRole('button', { name: 'Intră în cont', exact: true })).toBeVisible()
}

for (const role of Object.keys(destinations)) {
  test(`${role} profile offers working links to every permitted account page`, async ({ page }) => {
    test.setTimeout(180_000)
    const mock = await openProfile(page, role)
    const navigation = await openProfileNavigation(page)
    await expect(navigation.getByRole('button')).toHaveCount((destinations[role] ?? []).length)
    for (const [index, destination] of (destinations[role] ?? []).entries()) {
      await navigation.getByRole('button').nth(index).click()
      await expect(page).toHaveURL(new RegExp(`page=${destination}(?:&|$)`))
      await expect(page.locator('[data-profile-workspace]')).toBeHidden()
      await page.goBack()
      await expect(page.getByRole('heading', { name: 'Profilul meu', exact: true })).toBeVisible()
    }
    if (role === 'CLIENT' && process.env.PROFILE_CAPTURE) {
      await page.locator('#profile-navigation-title').click()
      for (const width of [1280, 390, 320]) {
        await page.setViewportSize({ width, height: width === 320 ? 568 : 900 })
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ path: `tool-results/profile-${width}.png`, fullPage: true, animations: 'disabled' })
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
      }
      await openProfileNavigation(page)
      await expect(page.locator('#profile-navigation-title')).toBeFocused()
      await expect(page.locator('#profile-navigation-title')).toBeInViewport()
    }
    expect(mock.writes).toEqual([])
    await logout(page)
  })
}

test('profile tabs, unsaved changes, theme, and account actions are understandable and usable', async ({ page }) => {
  await openProfile(page)
  const save = page.getByRole('button', { name: 'Salvează modificările', exact: true })
  await expect(save).toBeDisabled()
  const name = page.getByLabel('Nume complet', { exact: false })
  const original = await name.inputValue()
  await name.fill('')
  await page.getByRole('tab', { name: 'Preferințe', exact: true }).click()
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Completează numele' })).toBeVisible()
  await expect(name).toBeFocused()
  await expect(name).toHaveAttribute('aria-describedby', 'profile-save-error')
  await name.fill(`${original} test`)
  await page.getByRole('tab', { name: 'Date personale', exact: true }).focus()
  await page.keyboard.press('ArrowRight')
  await expect(page.getByRole('tab', { name: 'Preferințe', exact: true })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('button', { name: 'Întunecat', exact: true }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  await page.getByRole('button', { name: 'Luminos', exact: true }).click()
  await expect(page.locator('html')).not.toHaveClass(/dark/)
  await page.getByRole('tab', { name: 'Date personale', exact: true }).click()
  await expect(name).toHaveValue(`${original} test`)
  const navigation = await openProfileNavigation(page)
  await navigation.getByRole('button').first().click()
  await expect(page).toHaveURL(/page=dashboard/)
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.goBack()
  await expect(name).toHaveValue(`${original} test`)
  await page.getByRole('button', { name: 'Anulează', exact: true }).click()
  await expect(name).toHaveValue(original)
  await expect(save).toBeDisabled()
  await page.getByRole('tab', { name: 'Cont și date', exact: true }).click()
  await page.getByRole('button', { name: 'Schimbă în Proprietar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Treci la contul Proprietar?', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Păstrează contul actual', exact: true }).click()
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Descarcă profilul', exact: true }).click()
  expect((await download).suggestedFilename()).toBe('hqs-profilul-meu.json')
  await logout(page)
})

test('profile edits survive menus, history, failure and navigation during a pending save', async ({ page }) => {
  const mock = await openProfile(page)
  const bio = page.getByLabel('Despre tine', { exact: false })
  const marker = 'Ciorna pentru verificare'
  const save = page.getByRole('button', { name: 'Salvează modificările', exact: true })
  await bio.fill(`  ${marker}  `)
  await page.getByRole('navigation', { name: 'Acces rapid în cont' }).getByRole('button', { name: 'Dosare', exact: true }).click()
  await expect(page).toHaveURL(/page=dashboard/)
  await expect(page.locator('[data-profile-workspace]')).toHaveAttribute('inert', '')
  await expect(bio).toBeHidden()
  await page.goBack()
  await expect(bio).toHaveValue(`  ${marker}  `)
  await page.getByRole('button', { name: 'Deschide meniul contului', exact: true }).click()
  await page.locator('button[data-page="documente"]').click()
  await expect(page).toHaveURL(/page=documente/)
  await page.goBack()
  await expect(bio).toHaveValue(`  ${marker}  `)
  mock.failReads = true
  // Simulate the SDK's same-user sign-in event from another tab, without exposing or changing the session.
  await page.evaluate(() => {
    const storageKey = Object.keys(localStorage).find(key => /^sb-.*-auth-token$/.test(key))
    if (!storageKey) throw new Error('Expected an authenticated demo session')
    const channel = new BroadcastChannel(storageKey)
    channel.postMessage({ event: 'SIGNED_IN', session: JSON.parse(localStorage.getItem(storageKey)!) })
    channel.close()
  })
  await expect(page.getByRole('heading', { name: 'Nu putem verifica profilul', exact: true })).toBeVisible()
  await expect(bio).toBeHidden()
  await expect(page.locator('[data-profile-editor]')).toHaveAttribute('inert', '')
  mock.record.phone = '+40 700 000 123'
  mock.failReads = false
  await page.getByRole('button', { name: 'Încearcă din nou', exact: true }).click()
  await expect(bio).toHaveValue(`  ${marker}  `)
  await expect(page.getByLabel('Telefon', { exact: false })).toHaveValue('+40 700 000 123')
  mock.failNext = true
  await save.click()
  await expect(page.getByRole('alert').filter({ hasText: 'Nu am putut salva' })).toBeVisible()
  await expect(bio).toHaveValue(`  ${marker}  `)
  let release!: () => void
  mock.holdNext = new Promise<void>(resolve => { release = resolve })
  await save.click()
  await expect(save).toBeDisabled()
  await expect.poll(() => mock.writes.length).toBe(2)
  await page.getByRole('navigation', { name: 'Acces rapid în cont' }).getByRole('button', { name: 'Dosare', exact: true }).click()
  await page.goBack()
  await expect(save).toBeDisabled()
  release()
  await expect(page.getByText('Modificările au fost salvate.', { exact: true })).toBeVisible()
  expect(mock.writes).toEqual([{ bio: marker, updated_at: expect.any(String) }, { bio: marker, updated_at: expect.any(String) }])
  await expect(bio).toHaveValue(marker)
  await page.reload()
  await expect(bio).toHaveValue(marker)
  await bio.fill(` ${marker} `)
  await save.click()
  await expect(save).toBeDisabled()
  expect(mock.writes).toHaveLength(2)
  await bio.fill('Ciornă care trebuie ștearsă la deconectare')
  await logout(page)
  await expect(page.locator('[data-profile-workspace] input, [data-profile-workspace] textarea')).toHaveCount(0)
})

test('mocked account type changes update navigation and can be reversed', async ({ page }) => {
  const mock = await openProfile(page)
  await page.getByRole('tab', { name: 'Cont și date', exact: true }).click()
  await page.getByRole('button', { name: 'Schimbă în Proprietar', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmă contul Proprietar', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tip de cont: Proprietar', exact: true })).toBeVisible()
  const navigation = await openProfileNavigation(page)
  await expect(navigation.getByRole('button', { name: /Proprietățile mele/ })).toBeVisible()
  await page.getByRole('button', { name: 'Schimbă în Client', exact: true }).click()
  await page.getByRole('button', { name: 'Confirmă contul Client', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Tip de cont: Client', exact: true })).toBeVisible()
  expect(mock.writes).toEqual([{ role: 'OWNER', updated_at: expect.any(String) }, { role: 'CLIENT', updated_at: expect.any(String) }])
  await logout(page)
})

test('profile remains readable with a long name and dirty form on a narrow viewport', async ({ page }) => {
  const mock = await openProfile(page)
  mock.record.full_name = 'Alexandru'.repeat(13)
  await page.reload()
  await expect(page.getByLabel('Nume complet', { exact: false })).toHaveValue(mock.record.full_name as string)
  await page.setViewportSize({ width: 320, height: 568 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByLabel('Despre tine', { exact: false }).fill('Ciornă pe telefon')
  const save = page.getByRole('button', { name: 'Salvează modificările', exact: true })
  await save.scrollIntoViewIfNeeded()
  await expect(save).toBeInViewport()
  expect((await save.boundingBox())!.height).toBeGreaterThanOrEqual(44)
  await expect(page.getByRole('button', { name: 'Scroll inapoi sus', exact: true })).toHaveCount(0)
  expect((await page.locator('[data-profile-save-bar]').boundingBox())!.height).toBeLessThanOrEqual(112)
  await page.screenshot({ path: 'tool-results/profile-dirty-320.png', animations: 'disabled' })
  await page.getByRole('tab', { name: 'Preferințe', exact: true }).click()
  await expect(page.getByText('Subiecte de interes', { exact: true })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await page.getByRole('heading', { name: 'Preferințele tale', exact: true }).evaluate(element => element.scrollIntoView({ block: 'start', behavior: 'instant' }))
  for (const label of ['Automat', 'Întunecat', 'Luminos']) {
    const button = page.getByRole('button', { name: label, exact: true })
    await expect(button).toBeInViewport()
    await expect.poll(() => button.evaluate(element => {
      const box = element.getBoundingClientRect()
      return element.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2))
    })).toBe(true)
    await button.click()
    await expect(button).toHaveAttribute('aria-pressed', 'true')
  }
  await page.screenshot({ path: 'tool-results/profile-preferences-320.png', animations: 'disabled' })
  await page.getByRole('button', { name: 'Anulează', exact: true }).click()
  await page.getByRole('tab', { name: 'Cont și date', exact: true }).click()
  await page.getByRole('button', { name: 'Schimbă în Proprietar', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.screenshot({ path: 'tool-results/profile-role-dialog-320.png', animations: 'disabled' })
  const box = (await dialog.boundingBox())!
  expect(box.x).toBeGreaterThanOrEqual(0)
  expect(box.y).toBeGreaterThanOrEqual(0)
  expect(box.x + box.width).toBeLessThanOrEqual(320)
  expect(box.y + box.height).toBeLessThanOrEqual(568)
  await page.getByRole('button', { name: 'Închide schimbarea contului', exact: true }).click()
  await page.getByRole('button', { name: 'Înapoi sus', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Profilul meu', exact: true })).toBeInViewport()
  expect(mock.writes).toEqual([])
  await logout(page)
})
