import { expect, test, type Page } from '@playwright/test'
import { api, files, pasteFiles, rawCall, session, shot, unique } from './helpers'

// The whole company scenario in real browser sessions of five separate users (FLOWTASK_FINAL_AUDIT.md §4):
// an employee reports a bug with a screenshot and files, a developer works it through to Done, the
// employee asks to reopen and then confirms, a manager reviews it; another employee is kept out.
// Each step acts through the UI and checks the outcome through the API.

/** Console errors and uncaught exceptions of a page, for the final check. */
function watchErrors(page: Page) {
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(`exception: ${e.message}`))
  page.on('console', (m) => m.type() === 'error' && errors.push(`console: ${m.text()}`))
  return errors
}

async function answerDialog(page: Page, text: string, confirm: string) {
  const dialog = page.getByRole('dialog')
  await dialog.locator('textarea').fill(text)
  await dialog.getByRole('button', { name: confirm, exact: true }).click()
  await expect(dialog).toBeHidden()
}

test('32-step business workflow with five users', async ({ browser }, testInfo) => {
  test.setTimeout(300_000)
  const emp = await session(browser, 'emp_a')
  const dev = await session(browser, 'dev_a')
  const mgr = await session(browser, 'mgr')
  const errors = { emp: watchErrors(emp.page), dev: watchErrors(dev.page), mgr: watchErrors(mgr.page) }
  const title = unique('E2E Invoice does not submit')
  const projectName = unique('E2E Logistics')
  const note = 'INTERNAL: cause is an expired API key. Do not tell the customer.'
  let name = ''
  const get = (page: Page) => api(page, 'tasks.get_task', { name })
  const box = (page: Page) => page.getByRole('complementary', { name })

  await test.step('0. Manager creates a project', async () => {
    await mgr.page.goto('/flowtask/projects')
    await mgr.page.getByRole('button', { name: 'New project' }).first().click()
    await mgr.page.getByRole('dialog').locator('input').first().fill(projectName)
    await mgr.page.getByRole('dialog').getByRole('button', { name: 'Create project', exact: true }).click()
    await expect(mgr.page.getByText(projectName).first()).toBeVisible()
  })

  await test.step('1. Employee logs in and lands on My Requests', async () => {
    await emp.page.goto('/flowtask')
    await expect(emp.page).toHaveURL(/\/flowtask\/requests/)
  })

  const form = emp.page.locator('form').filter({ has: emp.page.getByRole('button', { name: 'Send request' }) })
  await test.step('2–3. Bug report with title and description', async () => {
    if (!(await form.isVisible())) await emp.page.getByRole('button', { name: 'New request' }).first().click()
    await form.getByRole('textbox', { name: 'Title' }).fill(title)
    await form.getByRole('textbox', { name: 'Description' }).fill('Pressing "Send" in Sales shows an error. Screenshot and files attached.')
    await form.getByRole('combobox', { name: 'Request type' }).selectOption('Bug')
  })

  await test.step('4. A screenshot pasted with Ctrl+V shows as a thumbnail', async () => {
    await form.getByRole('textbox', { name: 'Description' }).focus()
    await pasteFiles(emp.page, [files.png('pasted-screenshot.png', [220, 38, 38])])
    await expect(form.locator('img').first()).toBeVisible()
  })

  await test.step('5. PDF and Excel are listed before sending', async () => {
    await form.locator('input[type=file]').setInputFiles([files.pdf('Invoice December.pdf'), files.xlsx('Отчёт за декабрь.xlsx')])
    await expect(form).toContainText('Invoice December.pdf')
    await expect(form).toContainText('Отчёт за декабрь.xlsx')
  })

  await test.step('6–7. Urgency High; the request is sent with its three files', async () => {
    await form.getByRole('combobox', { name: 'Urgency' }).selectOption('High')
    await shot(emp.page, testInfo, 'flow-06-request-form')
    await form.getByRole('button', { name: 'Send request' }).click()
    await expect(emp.page).toHaveURL(/task[=/](FT-\d+)/)
    name = emp.page.url().match(/(FT-\d+)/)![1]
    await expect.poll(async () => (await get(emp.page)).attachments.length, { timeout: 20_000 }).toBe(3)
    const t = await get(emp.page)
    expect([t.status, t.task_type, t.requested_urgency]).toEqual(['Inbox', 'Bug', 'High'])
  })

  await test.step('8–9. The developer finds it in Inbox and has a notification', async () => {
    await dev.page.goto('/flowtask/inbox')
    await expect(dev.page.locator('[data-task]', { hasText: title })).toBeVisible()
    await expect.poll(async () => (await api(dev.page, 'account.notifications')).items.some((n: any) => n.document_name === name)).toBe(true)
  })

  await test.step('10–11. The developer opens it, sees the images and downloads every file', async () => {
    await dev.page.goto(`/flowtask/inbox?task=${name}`)
    await expect(dev.page.getByRole('button', { name: 'Accept', exact: true })).toBeVisible()
    await expect(dev.page.locator('img[src*="/private/files/"]').first()).toBeVisible()
    const links = await dev.page.locator('a[href*="/private/files/"]').evaluateAll((as) => [...new Set(as.map((a) => (a as HTMLAnchorElement).href))])
    expect(links.length).toBeGreaterThanOrEqual(3)
    for (const href of links) expect((await dev.page.request.get(href)).status(), href).toBe(200)
    await shot(dev.page, testInfo, 'flow-11-developer-panel')
  })

  await test.step('12. Accept: assigned to the developer, To Do', async () => {
    await box(dev.page).getByRole('button', { name: 'Accept', exact: true }).click()
    await expect.poll(async () => [(await get(dev.page)).status, (await get(dev.page)).assigned_to]).toEqual(['To Do', expect.stringContaining('dev.a@')])
  })

  await test.step('13. Project, priority High and a due date', async () => {
    await box(dev.page).getByRole('button', { name: /^Priority:/ }).click()
    await dev.page.getByRole('option', { name: /High/ }).click()
    // the empty Organize fields wait behind "N more fields" (2026-12-27)
    await box(dev.page).getByRole('button', { name: /more fields?$/ }).click()
    await box(dev.page).getByRole('button', { name: 'Project', exact: true }).click()
    await dev.page.getByRole('option', { name: projectName }).click()
    await box(dev.page).getByRole('button', { name: /^Due date:/ }).click()
    await dev.page.getByRole('button', { name: /^Tomorrow/ }).click()
    await expect.poll(async () => {
      const t = await get(dev.page)
      return [t.priority, !!t.project, !!t.due_date]
    }).toEqual(['High', true, true])
  })

  await test.step('14. The developer asks for details: Waiting on the requester', async () => {
    await box(dev.page).getByRole('button', { name: 'Ask for details', exact: true }).click()
    await answerDialog(dev.page, 'Which customer? Please send the error text too.', 'Send question')
    await expect.poll(async () => [(await get(dev.page)).status, (await get(dev.page)).waiting_on]).toEqual(['Waiting', 'Requester'])
  })

  await test.step('15. The employee is notified and sees the question', async () => {
    await expect.poll(async () => (await api(emp.page, 'account.notifications')).items.some((n: any) => n.document_name === name)).toBe(true)
    await emp.page.goto(`/flowtask/requests?task=${name}`)
    await expect(emp.page.getByText('The developer needs more information')).toBeVisible()
  })

  await test.step('16. The employee replies with text and another screenshot; the task resumes', async () => {
    const box = emp.page.getByRole('textbox', { name: 'Comment' })
    await box.fill('Customer: "Orzu Savdo". The error text is on the screenshot.')
    await box.focus()
    await pasteFiles(emp.page, [files.png('reply-screenshot.png', [37, 99, 235])])
    await emp.page.getByRole('button', { name: 'Comment', exact: true }).click()
    await expect.poll(async () => (await get(dev.page)).status, { timeout: 20_000 }).not.toBe('Waiting')
    const timeline = await api(emp.page, 'comments.timeline', { task: name })
    expect(JSON.stringify(timeline)).toContain('reply-screenshot')
  })

  let timerStarted = 0
  await test.step('17–18. In Progress, and a timer starts', async () => {
    await dev.page.goto(`/flowtask/inbox?task=${name}`)
    await box(dev.page).locator('[data-prop-group]').first().getByRole('button', { name: /^Status:/ }).click()
    await dev.page.getByRole('option', { name: /In Progress/ }).click()
    await expect.poll(async () => (await get(dev.page)).status).toBe('In Progress')
    await box(dev.page).getByRole('button', { name: 'Start timer' }).click()
    await expect.poll(async () => (await api(dev.page, 'time.get_timer')).entry?.task).toBe(name)
    timerStarted = Date.now()
  })

  await test.step('19–20. After a refresh the same timer is still running', async () => {
    const before = (await api(dev.page, 'time.get_timer')).entry.name
    await dev.page.reload()
    await expect(box(dev.page).getByRole('button', { name: /^\d+:\d\d/ }).first()).toBeVisible()
    expect((await api(dev.page, 'time.get_timer')).entry.name).toBe(before)
  })

  await test.step('21–22. Checklist of three, two subtasks; the checklist is completed', async () => {
    // empty lists are small buttons until pressed (2026-12-27)
    await box(dev.page).getByRole('button', { name: 'Checklist', exact: true }).click()
    for (const item of ['Reproduce the error', 'Fix it', 'Test it']) {
      await box(dev.page).getByRole('textbox', { name: 'Add an item' }).fill(item)
      await box(dev.page).getByRole('textbox', { name: 'Add an item' }).press('Enter')
      await expect(dev.page.getByText(item, { exact: true })).toBeVisible()
    }
    await box(dev.page).getByRole('button', { name: 'Subtask', exact: true }).click()
    for (const sub of ['Check the server log', 'Answer the customer']) {
      await box(dev.page).getByRole('textbox', { name: 'Add a subtask' }).fill(sub)
      await box(dev.page).getByRole('textbox', { name: 'Add a subtask' }).press('Enter')
      await expect(dev.page.getByText(sub)).toBeVisible()
    }
    await expect.poll(async () => [(await get(dev.page)).checklist.length, (await get(dev.page)).subtasks.length]).toEqual([3, 2])
    for (let i = 0; i < 3; i++) {
      await box(dev.page).getByRole('button', { name: 'Mark as done' }).first().click()
      await expect(box(dev.page).getByRole('button', { name: 'Mark as not done' })).toHaveCount(i + 1)
    }
    await expect.poll(async () => (await get(dev.page)).checklist.every((c: any) => c.done)).toBe(true)
  })

  await test.step('23. An internal note', async () => {
    await box(dev.page).getByRole('button', { name: 'Internal', exact: true }).click()
    await box(dev.page).getByRole('textbox', { name: 'Internal note' }).fill(note)
    await box(dev.page).getByRole('button', { name: 'Add note', exact: true }).click()
    await expect(dev.page.getByText(note)).toBeVisible()
  })

  await test.step('24. Timer stopped and 45 minutes added by hand', async () => {
    // a timer entry counts whole minutes, so let it run past half a minute
    const wait = 35_000 - (Date.now() - timerStarted)
    if (wait > 0) await dev.page.waitForTimeout(wait)
    await box(dev.page).getByRole('button', { name: /^\d+:\d\d/ }).first().click()
    await expect.poll(async () => (await api(dev.page, 'time.get_timer')).entry).toBeFalsy()
    await box(dev.page).getByRole('button', { name: 'Add time' }).click()
    await dev.page.locator('input[type=number][max="1440"]').fill('45')
    await dev.page.locator('form').filter({ has: dev.page.locator('input[type=number][max="1440"]') }).getByRole('button', { name: 'Add', exact: true }).click()
    await expect.poll(async () => (await get(dev.page)).actual_minutes).toBeGreaterThanOrEqual(46)
  })

  await test.step('25–26. In Review, then Complete', async () => {
    await box(dev.page).locator('[data-prop-group]').first().getByRole('button', { name: /^Status:/ }).click()
    await dev.page.getByRole('option', { name: /In Review/ }).click()
    await expect.poll(async () => (await get(dev.page)).status).toBe('In Review')
    await box(dev.page).getByRole('button', { name: 'Complete', exact: true }).click()
    await expect.poll(async () => (await get(dev.page)).status).toBe('Done')
  })

  await test.step('27. The employee hears it is done and never sees the internal note', async () => {
    await emp.page.goto(`/flowtask/requests?task=${name}`)
    await expect(emp.page.getByText('The work is done')).toBeVisible()
    await expect(emp.page.getByText(note)).toHaveCount(0)
    expect(JSON.stringify(await api(emp.page, 'comments.timeline', { task: name }))).not.toContain('expired API key')
  })

  await test.step('28. The employee asks to reopen', async () => {
    await emp.page.getByRole('button', { name: 'Ask to reopen', exact: true }).click()
    await answerDialog(emp.page, 'Some invoices still do not go out.', 'Send')
    await expect.poll(async () => !!Number((await get(emp.page)).reopen_requested)).toBe(true)
  })

  await test.step('29–30. The developer reopens it and resolves it again', async () => {
    await dev.page.goto(`/flowtask/my?task=${name}`)
    await expect(dev.page.getByText('The requester asked to reopen')).toBeVisible()
    await box(dev.page).getByRole('button', { name: 'Reopen', exact: true }).click()
    if (await dev.page.getByRole('dialog').isVisible()) await answerDialog(dev.page, 'Checking again', 'Reopen')
    await expect.poll(async () => (await get(dev.page)).status).not.toBe('Done')
    await box(dev.page).getByRole('button', { name: 'Complete', exact: true }).click()
    await expect.poll(async () => (await get(dev.page)).status).toBe('Done')
  })

  await test.step('31. The employee confirms', async () => {
    await emp.page.goto(`/flowtask/requests?task=${name}`)
    await emp.page.getByRole('button', { name: 'Confirm, it works', exact: true }).click()
    await expect.poll(async () => !!(await get(emp.page)).confirmed_on).toBe(true)
  })

  await test.step('32. The manager reviews reports and the full history', async () => {
    await mgr.page.goto('/flowtask/reports')
    await expect(mgr.page.getByRole('heading', { name: 'Reports' })).toBeVisible()
    await mgr.page.goto(`/flowtask/task/${name}`)
    await expect(mgr.page.getByText(note)).toBeVisible()
    await shot(mgr.page, testInfo, 'flow-32-manager-history', true)
  })

  await test.step('33. Another employee cannot open the request; a developer can', async () => {
    const other = await session(browser, 'emp_b')
    await other.page.goto(`/flowtask/task/${name}`)
    await expect(other.page.getByText('Task not found')).toBeVisible()
    expect((await rawCall(other.page, 'flowtask.api.tasks.get_task', { name })).status).toBe(404)
    await other.context.close()
    const devB = await session(browser, 'dev_b')
    await devB.page.goto(`/flowtask/task/${name}`)
    await expect(devB.page.getByText(note)).toBeVisible()
    await devB.context.close()
  })

  await test.step('No console errors for the three main users', async () => {
    expect(errors).toEqual({ emp: [], dev: [], mgr: [] })
  })
  await emp.context.close()
  await dev.context.close()
  await mgr.context.close()
})
