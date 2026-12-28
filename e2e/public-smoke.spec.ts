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
