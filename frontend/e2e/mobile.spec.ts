import { expect, test } from '@playwright/test'
import { api, login, noSidewaysScroll, unique } from './helpers'

// Phones (the mobile project uses a Pixel 7 profile; 360 and 390 px are checked explicitly).
for (const width of [360, 390]) {
  test(`employee at ${width} px: bottom navigation, request from the round button, no sideways scroll`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await login(page, 'emp_a')
    await page.goto('/flowtask')
    const nav = page.getByRole('navigation', { name: 'Main navigation' }).last()
    await expect(nav).toBeVisible()
    await expect(nav.getByRole('link', { name: /Requests/ })).toBeVisible()
    await noSidewaysScroll(page)

    const title = unique('E2E phone request with a rather long title to see that it wraps properly')
    await nav.getByRole('button', { name: 'New Request' }).click()
    const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Send request' }) })
    await form.getByRole('textbox', { name: 'Title' }).fill(title)
    const created = page.waitForResponse((r) => r.url().includes('tasks.create_task') && r.ok())
    await form.getByRole('button', { name: 'Send request' }).tap()
    const name = (await (await created).json()).message.name as string
    await page.goto(`/flowtask/requests?task=${name}`)
    await expect(page.getByText(title).first()).toBeVisible()
    await noSidewaysScroll(page)
    // touch targets of the bottom bar are at least 40 px high
    for (const box of await nav.getByRole('link').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) expect(box).toBeGreaterThanOrEqual(40)
  })
}

test('developer at 390 px: inbox and a task full screen without sideways scroll', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page, 'dev_a')
  const task = await api(page, 'tasks.create_task', { values: { title: unique('E2E phone task'), description: 'x'.repeat(400) } })
  await page.goto('/flowtask/inbox')
  await noSidewaysScroll(page)
  await page.goto(`/flowtask/my?task=${task.name}`)
  const panel = page.getByRole('complementary', { name: task.name })
  await expect(panel).toBeVisible()
  const { width } = (await panel.boundingBox())!
  expect(width).toBeGreaterThanOrEqual(385) // full screen on a phone
  await expect(panel.locator('[data-prop-group]').first()).toBeVisible()
  await noSidewaysScroll(page)
})
