import { expect, test } from '@playwright/test'
import { api, login, unique } from './helpers'

// The employee side must be usable without training: a title-only request in well under 15 seconds,
// in three actions (open, type, send), and it stays visible in My Requests.
test('an employee sends a title-only request in three actions and keeps tracking it', async ({ page }) => {
  await login(page, 'emp_a')
  await page.goto('/flowtask')
  await expect(page.getByRole('heading', { name: 'My Requests' })).toBeVisible()
  const title = unique('E2E VPN does not connect')
  const created = page.waitForResponse((r) => r.url().includes('tasks.create_task') && r.ok())

  const started = Date.now()
  await page.getByRole('button', { name: 'New Request' }).first().click() // 1
  const form = page.locator('form').filter({ has: page.getByRole('button', { name: 'Send request' }) })
  await form.getByRole('textbox', { name: 'Title' }).fill(title) // 2
  await form.getByRole('textbox', { name: 'Title' }).press('Control+Enter') // 3
  const name = (await (await created).json()).message.name as string
  expect(Date.now() - started, 'time to send').toBeLessThan(15_000)
  await expect(page.getByText(`Request ${name} sent`).first()).toBeVisible()

  const t = await api(page, 'tasks.get_task', { name })
  expect([t.status, t.requested_by]).toEqual(['Inbox', expect.stringContaining('emp.a@')])
  await page.goto('/flowtask/requests')
  await expect(page.getByRole('button', { name: new RegExp(title) })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: new RegExp(title) }).click()
  await expect(page).toHaveURL(new RegExp(`task=${name}`))
  // still editable by the employee while nobody has picked it up
  await expect(page.getByRole('complementary', { name }).getByRole('textbox', { name: 'Title' })).toHaveValue(title)
})
