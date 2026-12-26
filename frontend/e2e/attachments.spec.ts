import { expect, test, type Page } from '@playwright/test'
import { api, dropFiles, files, login, pasteFiles, rawCall, session, unique } from './helpers'

// Attachments are daily work here: "change this part" tasks come with screenshots. Every way in
// (paste, pick, drop) is checked where people use it, and every file is checked on the server.

/** The task the next create_task call makes, read from the server's own answer. */
function createdName(page: Page) {
  return page.waitForResponse((r) => r.url().includes('tasks.create_task') && r.ok()).then(async (r) => (await r.json()).message.name as string)
}

test('New Task dialog: pasted, picked and dropped files all arrive; a blocked type says why', async ({ page }) => {
  await login(page, 'dev_a')
  await page.goto('/flowtask/my')
  await page.getByRole('button', { name: 'New Task' }).first().click()
  const dialog = page.getByRole('dialog')
  const form = dialog.locator('form')
  await dialog.getByRole('textbox', { name: 'Task title' }).fill(unique('E2E change the save button'))

  await dialog.getByRole('textbox', { name: 'Task title' }).focus()
  await pasteFiles(page, [files.png('screenshot.png', [220, 38, 38])])
  await dropFiles(form, [files.png('screenshot.png', [22, 163, 74]), files.txt('Hisobot 2026 yil.txt')])
  await form.locator('input[type=file]').setInputFiles([files.pdf('Счёт на оплату.pdf'), files.exe('tool.exe')])

  // the blocked type is named, the rest stay listed
  await expect(form.getByRole('alert').filter({ hasText: /EXE files cannot be attached\. Allowed: PNG/ })).toBeVisible()
  for (const n of ['Hisobot 2026 yil.txt', 'Счёт на оплату.pdf']) await expect(form).toContainText(n)
  await expect(form.locator('img')).toHaveCount(2)

  const created = createdName(page)
  await dialog.getByRole('button', { name: 'Create task' }).click()
  const name = await created
  await expect.poll(async () => (await api(page, 'tasks.get_task', { name })).attachments.length, { timeout: 20_000 }).toBe(4)
  const names = (await api(page, 'tasks.get_task', { name })).attachments.map((f: any) => f.file_name).sort()
  // two different screenshots with the same name are both kept
  expect(names.filter((n: string) => n.startsWith('screenshot'))).toHaveLength(2)
  expect(names).toEqual(expect.arrayContaining(['Hisobot 2026 yil.txt', 'Счёт на оплату.pdf']))
  expect(names.some((n: string) => n.endsWith('.exe'))).toBe(false)
})

test('Task panel: drop a file, view pictures full screen, download the original', async ({ page }) => {
  await login(page, 'dev_a')
  const task = await api(page, 'tasks.create_task', { values: { title: unique('E2E pictures') } })
  await page.goto(`/flowtask/my?task=${task.name}`)
  const panel = page.getByRole('complementary', { name: task.name })
  // a task with no files shows no attachments section: files dropped anywhere on the panel are attached
  await expect(panel.getByRole('button', { name: 'File', exact: true })).toBeVisible()
  await dropFiles(panel.getByRole('textbox', { name: 'Title' }), [files.png('first.png', [91, 91, 214]), files.png('second.png', [217, 119, 6])])
  await expect(panel.getByRole('button', { name: 'View first.png' })).toBeVisible({ timeout: 20_000 })
  await expect(panel.getByRole('button', { name: 'View second.png' })).toBeVisible()

  await panel.getByRole('button', { name: 'View first.png' }).click()
  const viewer = page.getByRole('dialog', { name: 'Picture viewer' })
  await expect(viewer).toBeVisible()
  const img = viewer.locator('[data-test="stage"] img')
  await expect(img).toHaveAttribute('alt', 'first.png')
  const before = await img.evaluate((el) => el.getBoundingClientRect().width)
  await viewer.getByRole('button', { name: 'Zoom in' }).click()
  await expect.poll(() => img.evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThan(before)
  // the two uploads may finish in either order: step to the other picture whichever side it is on
  const next = viewer.getByRole('button', { name: 'Next picture' })
  await ((await next.isEnabled()) ? next : viewer.getByRole('button', { name: 'Previous picture' })).click()
  await expect(img).toHaveAttribute('alt', 'second.png')
  const href = await viewer.getByRole('link', { name: 'Download second.png' }).getAttribute('href')
  expect((await page.request.get(href!)).status()).toBe(200)
  await page.keyboard.press('Escape')
  await expect(viewer).toBeHidden()

  // still there after a reload
  await page.reload()
  await expect(panel.getByRole('button', { name: 'View second.png' })).toBeVisible()
})

test('A screenshot pasted into a comment shows as a picture in the history', async ({ page }) => {
  await login(page, 'dev_a')
  const task = await api(page, 'tasks.create_task', { values: { title: unique('E2E comment picture') } })
  await page.goto(`/flowtask/my?task=${task.name}`)
  const panel = page.getByRole('complementary', { name: task.name })
  const box = panel.getByRole('textbox', { name: 'Comment' })
  await box.fill('This is the button I mean')
  await box.focus()
  await pasteFiles(page, [files.png('comment-shot.png', [37, 99, 235])])
  await panel.getByRole('button', { name: 'Comment', exact: true }).click()
  await expect(panel.locator('img[alt="comment-shot.png"]').first()).toBeVisible({ timeout: 20_000 })
})

test('Private files follow the task: another employee and a guest cannot download them', async ({ browser }) => {
  const emp = await session(browser, 'emp_a')
  const req = await api(emp.page, 'tasks.create_task', { values: { title: unique('E2E private file') } })
  await emp.page.goto(`/flowtask/requests?task=${req.name}`)
  const panel = emp.page.getByRole('complementary', { name: req.name })
  await panel.locator('section').filter({ hasText: /^Attachments/ }).locator('input[type=file]').setInputFiles([files.pdf('salary-list.pdf')])
  await expect.poll(async () => (await api(emp.page, 'tasks.get_task', { name: req.name })).attachments.length, { timeout: 20_000 }).toBe(1)
  const url = (await api(emp.page, 'tasks.get_task', { name: req.name })).attachments[0].file_url
  expect(url).toContain('/private/files/')
  expect((await emp.page.request.get(url)).status()).toBe(200)

  const other = await session(browser, 'emp_b')
  expect((await other.page.request.get(url)).status()).toBeGreaterThanOrEqual(403)
  expect((await rawCall(other.page, 'flowtask.api.tasks.get_task', { name: req.name })).status).toBe(404)
  const guest = await browser.newContext()
  expect((await guest.request.get(new URL(url, emp.page.url()).toString())).status()).toBeGreaterThanOrEqual(403)
  await Promise.all([emp.context.close(), other.context.close(), guest.close()])
})
