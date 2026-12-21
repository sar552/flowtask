import { expect, test } from '@playwright/test'
import { api, rawCall, session, unique } from './helpers'
import { users } from './env'

// A worker (FlowTask Worker, decided 2026-12-21) does the tasks given to them like a developer but sees
// only their own tasks: no Inbox, no Reports, nobody else's work. A task they give is moved by its assignee.

test('a worker sees only their own tasks, completes the one given to them, and gives one to a developer', async ({ browser }) => {
  const devA = await session(browser, 'dev_a')
  const mine = unique('E2E worker: install 5 glass panels')
  const notMine = unique('E2E worker: developer-only job')
  const given = await api(devA.page, 'tasks.create_task', { values: { title: mine, assigned_to: users().wrk.email, status: 'To Do' } })
  const hidden = await api(devA.page, 'tasks.create_task', { values: { title: notMine, assigned_to: users().dev_b.email, status: 'To Do' } })

  const wrk = await session(browser, 'wrk')
  // the worker's home is My Tasks; the sidebar has no Inbox and no Reports
  await wrk.page.goto('/flowtask/')
  await expect(wrk.page).toHaveURL(/\/flowtask\/my/)
  const nav = wrk.page.getByRole('navigation').first()
  await expect(nav).toContainText('My Tasks')
  await expect(nav.getByRole('link', { name: /^Inbox/ })).toHaveCount(0)
  await expect(nav.getByRole('link', { name: /^Reports/ })).toHaveCount(0)
  await expect(wrk.page.locator('main')).toContainText(mine)

  // All Tasks lists only their own work; another person's task answers like a missing one
  await wrk.page.goto('/flowtask/tasks')
  await expect(wrk.page.locator('main')).toContainText(mine)
  await expect(wrk.page.locator('main')).not.toContainText(notMine)
  expect((await rawCall(wrk.page, 'flowtask.api.tasks.get_task', { name: hidden.name })).status).toBe(404)
  expect((await rawCall(wrk.page, 'flowtask.api.tasks.list_tasks', { view: 'inbox' })).status).toBe(403)
  await wrk.page.goto('/flowtask/inbox')
  await expect(wrk.page).toHaveURL(/\/flowtask\/my/)

  // the task given to them: timer and Complete, as for a developer
  await wrk.page.goto(`/flowtask/task/${given.name}`)
  const main = wrk.page.locator('main')
  await expect(main.getByRole('button', { name: 'Start timer' })).toBeVisible()
  const done = wrk.page.waitForResponse((r) => r.url().includes('tasks.task_action') && r.ok())
  await main.getByRole('button', { name: 'Complete', exact: true }).click()
  await done
  expect((await api(wrk.page, 'tasks.get_task', { name: given.name })).status).toBe('Done')

  // a task the worker gives to Developer B: the worker plans it, only B moves it
  const toDev = await api(wrk.page, 'tasks.create_task', { values: { title: unique('E2E worker: check the price'), assigned_to: users().dev_b.email, status: 'To Do' } })
  expect(toDev.assigned_by).toBe(users().wrk.email)
  await wrk.page.goto(`/flowtask/task/${toDev.name}`)
  await expect(main).toContainText(`Only ${users().dev_b.full_name} can change the status of this task`)
  await expect(main.getByRole('button', { name: 'Complete', exact: true })).toHaveCount(0)
  expect((await rawCall(wrk.page, 'flowtask.api.tasks.task_action', { name: toDev.name, action: 'complete' })).status).toBe(403)

  // without an assignee it is a request: it waits in the developers' Inbox
  const request = await api(wrk.page, 'tasks.create_task', { values: { title: unique('E2E worker: the cutting machine is broken'), status: 'To Do' } })
  expect([request.status, request.assigned_to]).toEqual(['Inbox', null])
  const inbox = await api(devA.page, 'tasks.list_tasks', { view: 'inbox', page_length: 100 })
  expect(inbox.tasks.map((t: any) => t.name)).toContain(request.name)
})
