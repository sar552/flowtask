import { expect, test } from '@playwright/test'
import { api, rawCall, session, unique } from './helpers'
import { users } from './env'

// An assigned task belongs to its assignee (decided 2026-12-21): only they accept it, change its status
// and complete it. Whoever gave it and managers plan it and may cancel it; other developers read and comment.

test('a task given to Developer B: the giver plans, another developer comments, only B completes it', async ({ browser }) => {
  const devB = users().dev_b.full_name
  const mgr = await session(browser, 'mgr')
  const title = unique('E2E ownership: fix the price report')
  const task = await api(mgr.page, 'tasks.create_task', { values: { title, assigned_to: users().dev_b.email, status: 'To Do' } })

  // the manager gave it: the panel says whose work it is, no Complete, the status menu offers only Cancelled
  await mgr.page.goto(`/flowtask/task/${task.name}`)
  const mgrMain = mgr.page.locator('main')
  await expect(mgrMain).toContainText(`Only ${devB} can change the status of this task`)
  await expect(mgrMain.getByRole('button', { name: 'Complete', exact: true })).toHaveCount(0)
  await mgrMain.getByRole('button', { name: 'Status: To Do' }).first().click()
  await expect(mgr.page.getByRole('option')).toHaveText([/^To Do/, /^Cancelled/])
  await mgr.page.keyboard.press('Escape')

  // Developer A neither gave it nor works it: reads, comments, cannot take it or move it
  const devA = await session(browser, 'dev_a')
  await devA.page.goto(`/flowtask/task/${task.name}`)
  const aMain = devA.page.locator('main')
  await expect(aMain).toContainText(`This task is assigned to ${devB}. You can read it and comment.`)
  await expect(aMain.getByRole('button', { name: 'Complete', exact: true })).toHaveCount(0)
  await expect(aMain.getByRole('button', { name: 'Start timer' })).toHaveCount(0)
  await aMain.getByRole('textbox', { name: 'Comment' }).fill('I can help with the SQL')
  const commented = devA.page.waitForResponse((r) => r.url().includes('comments.add_comment') && r.ok())
  await aMain.getByRole('button', { name: 'Comment', exact: true }).click()
  await commented
  // naming yourself the assignee or completing it straight through the API is refused by the server
  for (const [method, args] of [
    ['flowtask.api.tasks.update_task', { name: task.name, values: { assigned_to: users().dev_a.email } }],
    ['flowtask.api.tasks.task_action', { name: task.name, action: 'complete' }],
  ] as const) {
    const res = await rawCall(devA.page, method, args)
    expect(res.status, method).toBe(403)
  }
  // on the board the card opens but does not drag
  await devA.page.goto('/flowtask/tasks?layout=board')
  const card = devA.page.locator('[data-card]', { hasText: title })
  await expect(card).toHaveAttribute('data-locked', '')
  let moved = false
  devA.page.on('request', (r) => r.url().includes('tasks.move_task') && (moved = true))
  await card.dragTo(devA.page.locator('[data-status="In Progress"]'), { targetPosition: { x: 60, y: 8 } })
  await devA.page.waitForTimeout(500)
  expect(moved).toBe(false)
  expect((await api(devA.page, 'tasks.get_task', { name: task.name })).status).toBe('To Do')

  // Developer B works it: Complete is there and does its job
  const devBSession = await session(browser, 'dev_b')
  await devBSession.page.goto(`/flowtask/task/${task.name}`)
  const bMain = devBSession.page.locator('main')
  await expect(bMain).not.toContainText('can change the status of this task')
  await expect(bMain.getByRole('button', { name: 'Start timer' })).toBeVisible()
  const done = devBSession.page.waitForResponse((r) => r.url().includes('tasks.task_action') && r.ok())
  await bMain.getByRole('button', { name: 'Complete', exact: true }).click()
  await done
  expect((await api(devBSession.page, 'tasks.get_task', { name: task.name })).status).toBe('Done')

  for (const s of [mgr, devA, devBSession]) await s.context.close()
})
