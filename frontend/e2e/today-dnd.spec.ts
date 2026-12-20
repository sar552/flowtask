import { expect, test } from '@playwright/test'
import { login, unique } from './helpers'

// Today: a developer drags their own tasks into an order; the order is saved and comes back after a reload.
test('drag and drop on Today sets the order and it survives a reload', async ({ page }) => {
  await login(page, 'dev_a')
  await page.goto('/flowtask/today')
  const prefix = unique('E2E day')
  const add = page.getByRole('textbox', { name: 'Add a task for today' })
  for (const n of ['first', 'second', 'third']) {
    await add.fill(`${prefix} ${n}`)
    await add.press('Enter')
    await expect(page.locator('[data-task]', { hasText: `${prefix} ${n}` })).toBeVisible()
  }
  const rows = page.locator('[data-task]', { hasText: prefix })
  const order = async () => (await rows.allInnerTexts()).map((t) => t.match(/(first|second|third)/)![1])
  const before = await order()
  expect(before).toHaveLength(3)

  const saved = page.waitForResponse((r) => r.url().includes('tasks.reorder_day') && r.ok())
  await rows.nth(2).dragTo(rows.nth(0), { targetPosition: { x: 40, y: 4 } })
  await saved
  const after = await order()
  expect(after[0]).toBe(before[2])

  await page.reload()
  await expect(rows).toHaveCount(3)
  expect(await order()).toEqual(after)
})
