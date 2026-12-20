import { expect, test } from '@playwright/test'
import { api, rawCall, session, unique } from './helpers'

// What each role sees and may do, checked in real sessions and on the server, not only in the UI.

test('each role gets its own navigation', async ({ browser }) => {
  const nav = (page: import('@playwright/test').Page) => page.getByRole('navigation', { name: 'Main navigation' })
  const emp = await session(browser, 'emp_a')
  await emp.page.goto('/flowtask')
  await expect(nav(emp.page).getByRole('link', { name: 'My Requests' })).toBeVisible()
  for (const hidden of ['Inbox', 'All Tasks', 'Reports', 'Calendar']) await expect(nav(emp.page).getByRole('link', { name: hidden })).toHaveCount(0)
  // a developer-only address sends the employee back to their requests
  await emp.page.goto('/flowtask/inbox')
  await expect(emp.page).toHaveURL(/\/flowtask\/requests/)

  const dev = await session(browser, 'dev_a')
  await dev.page.goto('/flowtask/inbox')
  for (const shown of ['Inbox', 'My Tasks', 'Today', 'All Tasks', 'Calendar']) await expect(nav(dev.page).getByRole('link', { name: shown })).toBeVisible()

  const mgr = await session(browser, 'mgr')
  await mgr.page.goto('/flowtask/inbox')
  await expect(nav(mgr.page).getByRole('link', { name: 'Reports' })).toBeVisible()
  await Promise.all([emp.context.close(), dev.context.close(), mgr.context.close()])
})

test('internal notes stay with developers', async ({ browser }) => {
  const emp = await session(browser, 'emp_a')
  const dev = await session(browser, 'dev_a')
  const req = await api(emp.page, 'tasks.create_task', { values: { title: unique('E2E role note') } })
  const secret = `INTERNAL ${unique('server password rotated')}`
  await api(dev.page, 'comments.add_comment', { task: req.name, content: `<p>${secret}</p>`, internal: 1 })
  await api(dev.page, 'comments.add_comment', { task: req.name, content: '<p>We are on it</p>' })

  const timeline = JSON.stringify(await api(emp.page, 'comments.timeline', { task: req.name }))
  expect(timeline).toContain('We are on it')
  expect(timeline).not.toContain(secret)
  await emp.page.goto(`/flowtask/requests?task=${req.name}`)
  await expect(emp.page.getByText('We are on it')).toBeVisible()
  await expect(emp.page.getByText(secret)).toHaveCount(0)
  await expect(emp.page.getByRole('button', { name: 'Internal', exact: true })).toHaveCount(0)
  // and the server refuses an internal note from an employee
  const res = await rawCall(emp.page, 'flowtask.api.comments.add_comment', { task: req.name, content: '<p>x</p>', internal: 1 })
  expect(res.status).toBe(403)
  await Promise.all([emp.context.close(), dev.context.close()])
})

test('a personal task and its subtasks are private, also from managers', async ({ browser }) => {
  const dev = await session(browser, 'dev_a')
  const word = unique('E2Epersonal')
  const own = await api(dev.page, 'tasks.create_task', { values: { title: `${word} dentist`, visibility: 'Private' } })
  const sub = await api(dev.page, 'tasks.create_task', { values: { title: `${word} call the clinic`, parent_task: own.name } })
  expect((await api(dev.page, 'tasks.get_task', { name: sub.name })).visibility).toBe('Private')

  for (const who of ['dev_b', 'mgr', 'emp_a'] as const) {
    const other = await session(browser, who)
    for (const name of [own.name, sub.name]) expect((await rawCall(other.page, 'flowtask.api.tasks.get_task', { name })).status, `${who} ${name}`).toBe(404)
    const found = await rawCall(other.page, 'flowtask.api.tasks.search', { q: word })
    expect(JSON.stringify(found.body ?? '')).not.toContain(word)
    await other.page.goto(`/flowtask/task/${own.name}`)
    await expect(other.page.getByText(`${word} dentist`)).toHaveCount(0)
    await other.context.close()
  }
  await dev.context.close()
})

test('an employee sees only their own requests and cannot set internal fields', async ({ browser }) => {
  const a = await session(browser, 'emp_a')
  const b = await session(browser, 'emp_b')
  const word = unique('E2Eonly')
  const req = await api(a.page, 'tasks.create_task', { values: { title: `${word} printer` } })

  // B finds nothing and cannot open it
  expect(JSON.stringify((await rawCall(b.page, 'flowtask.api.tasks.search', { q: word })).body ?? '')).not.toContain(word)
  expect((await rawCall(b.page, 'flowtask.api.tasks.get_task', { name: req.name })).status).toBe(404)

  // A may fix the wording of a request nobody has picked up yet …
  const fresh = await api(a.page, 'tasks.get_task', { name: req.name })
  await api(a.page, 'tasks.update_task', { name: req.name, values: { title: `${word} printer on floor 2` }, modified: fresh.modified })
  expect((await api(a.page, 'tasks.get_task', { name: req.name })).title).toBe(`${word} printer on floor 2`)
  // … but not the priority, the assignee or the department
  for (const values of [{ priority: 'Urgent' }, { assigned_to: 'Administrator' }, { department: 'Management' }]) {
    const now = await api(a.page, 'tasks.get_task', { name: req.name })
    const res = await rawCall(a.page, 'flowtask.api.tasks.update_task', { name: req.name, values, modified: now.modified })
    expect([res.status, res.body?.exc_type], JSON.stringify(values)).toEqual([403, 'PermissionError'])
  }
  const after = await api(a.page, 'tasks.get_task', { name: req.name })
  expect([after.priority || 'No Priority', after.assigned_to || null]).toEqual(['No Priority', null])

  // reports are for developers and managers only
  expect((await rawCall(a.page, 'flowtask.api.reports.summary', {})).status).toBe(403)
  await Promise.all([a.context.close(), b.context.close()])
})
