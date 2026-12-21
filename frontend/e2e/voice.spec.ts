import { expect, test, type Locator, type Page } from '@playwright/test'
import { api, session, unique } from './helpers'

// Voice messages with Chrome's fake microphone (a steady tone, allowed without a prompt; see playwright.config.ts).
// An employee records one into a new request; the developer hears it on the task and answers with a voice comment.

async function record(page: Page, scope: Locator, ms = 2500) {
  await scope.getByRole('button', { name: 'Record a voice message' }).click()
  await expect(scope.getByRole('timer')).toBeVisible()
  await page.waitForTimeout(ms)
  await scope.getByRole('button', { name: 'Stop and attach' }).click()
  await expect(scope.getByRole('button', { name: 'Record a voice message' })).toBeVisible()
}

/** The recording reached the server and the browser can read it: a real length, served as audio to this user. */
async function playable(page: Page, audio: Locator) {
  await expect(audio).toHaveAttribute('src', /\/private\/files\//)
  const src = (await audio.getAttribute('src'))!
  const res = await page.request.get(src)
  expect(res.status()).toBe(200)
  expect(res.headers()['content-type']).toMatch(/^(audio|video)\/(webm|ogg|mp4)/)
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => (Number.isFinite(a.duration) ? a.duration : 0)), { timeout: 10_000 }).toBeGreaterThan(1)
}

test('an employee records a voice request; the developer hears it and answers by voice', async ({ browser }) => {
  const emp = await session(browser, 'emp_a', { permissions: ['microphone'] })
  await emp.page.goto('/flowtask')
  await emp.page.getByRole('button', { name: 'New Request' }).first().click()
  const form = emp.page.locator('form').filter({ has: emp.page.getByRole('button', { name: 'Send request' }) })
  const title = unique('E2E voice: report page is slow')
  await form.getByRole('textbox', { name: 'Title' }).fill(title)

  await form.getByRole('button', { name: 'Record a voice message' }).click()
  await expect(form.getByRole('button', { name: 'Send request' })).toBeDisabled() // not while the microphone is on
  await emp.page.waitForTimeout(2500)
  await form.getByRole('button', { name: 'Stop and attach' }).click()
  const pending = form.getByRole('list', { name: 'Files to attach' })
  await expect(pending.locator('audio')).toHaveCount(1)
  await expect(pending).toContainText(/Voice message \d\d-\d\d-\d\d\.webm/)

  const created = emp.page.waitForResponse((r) => r.url().includes('tasks.create_task') && r.ok())
  await form.getByRole('button', { name: 'Send request' }).click()
  const name = (await (await created).json()).message.name as string
  await expect.poll(async () => (await api(emp.page, 'tasks.get_task', { name })).attachments.length, { timeout: 15_000 }).toBe(1)
  const file = (await api(emp.page, 'tasks.get_task', { name })).attachments[0]
  expect(file.file_name).toMatch(/^Voice message \d\d-\d\d-\d\d\.webm$/)
  expect(file.is_private).toBeTruthy()

  // the developer opens the request: the message plays in the task's files
  const dev = await session(browser, 'dev_a', { permissions: ['microphone'] })
  await dev.page.goto(`/flowtask/task/${name}`)
  const main = dev.page.locator('main')
  const files = main.locator('section').filter({ hasText: /^Attachments/ })
  await expect(files).toContainText(file.file_name)
  await playable(dev.page, files.locator('audio'))

  // and answers with a comment that is only a voice message
  const box = main.locator('div').filter({ has: dev.page.getByRole('textbox', { name: 'Comment' }) }).last()
  await record(dev.page, box)
  await expect(box.locator('audio')).toHaveCount(1)
  const posted = dev.page.waitForResponse((r) => r.url().includes('comments.add_comment') && r.ok())
  await box.locator('[data-test=send]').click()
  await posted
  await expect(box.locator('audio')).toHaveCount(0, { timeout: 15_000 })
  const comment = main.locator('li').filter({ hasText: 'Attached 1 file' }).last()
  await expect(comment).toContainText(/Voice message/)
  await playable(dev.page, comment.locator('audio'))

  // the employee hears the answer too
  await emp.page.goto(`/flowtask/task/${name}`)
  const answer = emp.page.locator('main li').filter({ hasText: 'Attached 1 file' }).last()
  await playable(emp.page, answer.locator('audio'))

  await emp.context.close()
  await dev.context.close()
})

test('another employee cannot download the voice message', async ({ browser }) => {
  const emp = await session(browser, 'emp_a', { permissions: ['microphone'] })
  const { name } = await api(emp.page, 'tasks.create_task', { values: { title: unique('E2E private voice') } })
  await emp.page.goto(`/flowtask/task/${name}`)
  const files = emp.page.locator('main section').filter({ hasText: /^Attachments/ })
  await files.locator('input[type=file]').setInputFiles({ name: 'telegram ovoz.ogg', mimeType: 'audio/ogg', buffer: Buffer.from('OggS e2e voice') })
  // while uploading, the player in the list plays the local copy; wait for the saved file
  const saved = files.locator('audio[src*="/private/files/"]')
  await expect(saved).toHaveCount(1, { timeout: 15_000 })
  const src = (await saved.getAttribute('src'))!

  const other = await session(browser, 'emp_b')
  const res = await other.page.request.get(src)
  expect(res.status(), 'another employee downloads the voice file').toBeGreaterThanOrEqual(403)
  await emp.context.close()
  await other.context.close()
})
