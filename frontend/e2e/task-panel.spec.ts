import { expect, test } from '@playwright/test'
import { api, login, shot, unique } from './helpers'

// The task panel: fields in three named groups in the side column; empty Organize fields wait behind
// "N more fields" (2026-12-27); empty values read "+ Choose"; the start date and the estimate are picked
// from menus, and both survive a reload.
test('task panel fields are grouped and the planning fields are kept', async ({ page }, testInfo) => {
  await login(page, 'dev_a')
  const task = await api(page, 'tasks.create_task', { values: { title: unique('E2E panel'), status: 'To Do', task_type: 'Bug' } })
  await page.goto(`/flowtask/tasks?task=${task.name}`)
  const panel = page.getByRole('dialog').or(page.locator('aside')).filter({ has: page.locator('[data-prop-group]') }).first()
  await expect(panel.locator('[data-prop-group] h3')).toHaveText(['Work', 'Request', 'Organize'])
  await expect(panel.locator('[data-prop-group]').first().locator('dt')).toHaveText(['Status', 'Assignee', 'Priority', 'Due date'])
  await panel.getByRole('button', { name: /more fields?$/ }).click()

  const start = panel.getByRole('button', { name: /^Start date:/ })
  const estimate = panel.getByRole('button', { name: /^Estimate:/ })
  await expect(start).toHaveText('Choose')
  await expect(estimate).toHaveText('Choose')
  await shot(page, testInfo, 'panel-empty-light')

  await start.click()
  await page.getByRole('button', { name: /^Tomorrow/ }).click()
  await expect(start).not.toHaveText('Choose')
  await estimate.click()
  await page.getByRole('button', { name: '2h', exact: true }).click()
  await expect(estimate).toHaveText('2h')

  await page.reload()
  await expect(panel.getByRole('button', { name: /^Estimate:/ })).toHaveText('2h')
  await expect(panel.getByRole('button', { name: /^Start date:/ })).not.toHaveText('Choose')
  const saved = await api(page, 'tasks.get_task', { name: task.name })
  expect(saved.estimated_minutes).toBe(120)
  expect(saved.start_date).toBeTruthy()
  await shot(page, testInfo, 'panel-filled-light')
  await page.emulateMedia({ colorScheme: 'dark' })
  await shot(page, testInfo, 'panel-filled-dark')
})

test('the full task page on a phone keeps the same groups without sideways scrolling', async ({ page }, testInfo) => {
  await login(page, 'dev_a')
  const task = await api(page, 'tasks.create_task', { values: { title: unique('E2E panel phone'), status: 'To Do' } })
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto(`/flowtask/task/${task.name}`)
  await expect(page.locator('[data-prop-group] h3')).toHaveText(['Work', 'Request', 'Organize'])
  const width = await page.evaluate(() => document.scrollingElement!.scrollWidth)
  expect(width).toBeLessThanOrEqual(391)
  await shot(page, testInfo, 'panel-phone-390', true)
})
