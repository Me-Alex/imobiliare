import { test, expect } from '@playwright/test'

/**
 * Public smoke coverage that needs no credentials and no seeded account.
 * Runs in CI against a production build; the credential-gated specs in
 * this directory remain opt-in via AUTH_SMOKE_* environment variables.
 */

const PUBLIC_ROUTES = [
  '/',
  '/proprietati',
  '/zone',
  '/calculator-ipotecar',
  '/evaluare',
  '/contact',
  '/login',
  '/compara',
  '/termeni',
  '/confidentialitate',
  '/analiza-piata',
  '/servicii',
  '/despre-noi',
]

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('pm-cookies-accepted', 'necessary'),
  )
})

for (const route of PUBLIC_ROUTES) {
  test(`public route ${route} renders without page errors`, async ({ page }) => {
    const errors: string[] = []
    page.on('pageerror', (error) => errors.push(error.message))
    const response = await page.goto(route)
    expect(response?.status()).toBe(200)
    await expect(page.locator('body')).toContainText('HQS')
    expect(errors).toEqual([])
  })
}

test('catalog filters survive in the URL', async ({ page }) => {
  await page.goto('/proprietati?zona=Dorobanti&camere=2')
  await expect(page).toHaveURL(/zona=Dorobanti/)
  await expect(page).toHaveURL(/camere=2/)
})

test('legacy ?page= links redirect to canonical routes', async ({ page }) => {
  await page.goto('/?page=calculator')
  await expect(page).toHaveURL(/\/calculator-ipotecar/)
})

test('health endpoint reports configuration state without values', async ({
  request,
}) => {
  const response = await request.get('/api/health')
  expect([200, 503]).toContain(response.status())
  const body = await response.json()
  expect(['ok', 'misconfigured']).toContain(body.status)
  expect(Array.isArray(body.checks)).toBe(true)
  for (const check of body.checks) {
    expect(check).not.toHaveProperty('value')
  }
})

test('security headers are present on public pages', async ({ request }) => {
  const response = await request.get('/')
  const headers = response.headers()
  expect(headers['x-content-type-options']).toBe('nosniff')
  expect(headers['x-frame-options']).toBe('DENY')
  expect(headers['content-security-policy']).toContain("default-src 'self'")
})

for (const route of ['/cont', '/admin']) {
  test(`unauthenticated ${route} redirects to login`, async ({ page }) => {
    await page.goto(route)
    await expect(page).toHaveURL(/\/login$/)
  })
}

test('legal pages are noindex while in draft state', async ({ page }) => {
  for (const route of ['/termeni', '/confidentialitate']) {
    await page.goto(route)
    const robots = await page
      .locator('meta[name="robots"]')
      .getAttribute('content')
    expect(robots).toContain('noindex')
  }
})

test('robots.txt points at the sitemap and protects private areas', async ({
  request,
}) => {
  const response = await request.get('/robots.txt')
  expect(response.status()).toBe(200)
  const body = await response.text()
  expect(body).toContain('/sitemap.xml')
  expect(body).toContain('Disallow: /admin')
  expect(body).toContain('Disallow: /cont')
})

test('sitemap lists static public routes and no private areas', async ({
  request,
}) => {
  const response = await request.get('/sitemap.xml')
  expect(response.status()).toBe(200)
  const body = await response.text()
  expect(body).toContain('/proprietati')
  expect(body).toContain('/zone')
  expect(body).not.toContain('/admin')
  expect(body).not.toContain('/cont/')
  // Legal drafts stay out of the sitemap until real text lands.
  expect(body).not.toContain('/termeni')
  expect(body).not.toContain('/confidentialitate')
})

test('login page offers email sign-in', async ({ page }) => {
  await page.goto('/login')
  await expect(page.locator('input[type="email"]').first()).toBeVisible()
})

test('zone detail renders with an honest OSM surroundings state', async ({
  page,
}) => {
  await page.goto('/zone')
  const zoneLink = page.locator('a[href^="/zone/"]').first()
  // With no zones in the data source there is nothing to open; the
  // index itself rendering (covered above) is the smoke assertion.
  if ((await zoneLink.count()) === 0) return
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  await zoneLink.click()
  await expect(page).toHaveURL(/\/zone\/.+/)
  // The OSM section must settle into one of its honest states: loaded
  // data with attribution, insufficient listings, or unavailable.
  // It must never break the page or invent surroundings.
  await expect(page.locator('body')).toContainText(
    /OpenStreetMap|Împrejurimi/,
    { timeout: 20_000 },
  )
  expect(errors).toEqual([])
})
