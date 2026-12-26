import { expect, test } from '@playwright/test'
import { api, login, unique } from './helpers'

// Board: a card dragged to another column changes the task's status, and the change is still there
// after a reload, in the list and in the task's own page (direct URL).
test('a card dragged to In Progress keeps that status after a reload', async ({ page }) => {
  await login(page, 'dev_a')
  const title = unique('E2E board card')
  const task = await api(page, 'tasks.create_task', { values: { title } })
  await page.goto(`/flowtask/tasks?layout=board`)
  const card = page.locator('[data-card]', { hasText: title })
  await expect(card).toBeVisible()
  const target = page.locator('[data-status="In Progress"]')

  const saved = page.waitForResponse((r) => r.url().includes('tasks.move_task') && r.ok())
  await card.dragTo(target, { targetPosition: { x: 60, y: 8 } })
  await saved
  await expect(target.locator('[data-card]', { hasText: title })).toBeVisible()
  expect((await api(page, 'tasks.get_task', { name: task.name })).status).toBe('In Progress')

  await page.reload()
  await expect(page.locator('[data-status="In Progress"] [data-card]', { hasText: title })).toBeVisible()
  // All Tasks opens as the board (2026-12-27); the list is asked for
  await page.goto('/flowtask/tasks?layout=list')
  await expect(page.locator('[data-task]', { hasText: title }).getByRole('button', { name: 'Status: In Progress' })).toBeVisible()
  await page.goto(`/flowtask/task/${task.name}`)
  await expect(page.getByRole('button', { name: 'Status: In Progress' }).first()).toBeVisible()
  await page.reload()
  await expect(page.getByRole('textbox', { name: 'Title' })).toHaveValue(title)
})
