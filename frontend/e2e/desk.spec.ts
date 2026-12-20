import { expect, test } from '@playwright/test'
import { users } from './env'
import { api, rawCall, session, unique } from './helpers'

// Frappe Desk's own Assign To and comment endpoints, called over HTTP like the Desk form does.
// They must follow FlowTask's rules: who may assign, to whom, history; comments live in FlowTask.
test('Desk Assign To and comments follow FlowTask rules', async ({ browser }) => {
  const emp = await session(browser, 'emp_a')
  const dev = await session(browser, 'dev_a')
  const devB = users().dev_b.email
  const req = await api(emp.page, 'tasks.create_task', { values: { title: unique('E2E desk assign') } })
  const assign = (page: typeof emp.page, name: string, to: string) =>
    rawCall(page, 'frappe.desk.form.assign_to.add', { doctype: 'FlowTask Task', name, assign_to: [to] })
  const unassign = (page: typeof emp.page, name: string, who: string) =>
    rawCall(page, 'frappe.desk.form.assign_to.remove', { doctype: 'FlowTask Task', name, assign_to: who })

  // an employee cannot assign their own request to someone through Desk
  expect((await assign(emp.page, req.name, devB)).status).toBe(403)
  expect((await api(dev.page, 'tasks.get_task', { name: req.name })).assigned_to || null).toBeNull()

  // a developer can, and FlowTask records and announces it
  const task = await api(dev.page, 'tasks.create_task', { values: { title: unique('E2E desk assign dev') } })
  expect((await assign(dev.page, task.name, devB)).status).toBe(200)
  expect((await api(dev.page, 'tasks.get_task', { name: task.name })).assigned_to).toBe(devB)
  expect(JSON.stringify(await api(dev.page, 'comments.timeline', { task: task.name }))).toContain('Assignment')

  // removing "someone else" does not clear the real assignee (Desk would)
  expect((await unassign(dev.page, task.name, users().dev_a.email)).status).toBe(200)
  expect((await api(dev.page, 'tasks.get_task', { name: task.name })).assigned_to).toBe(devB)
  expect((await unassign(dev.page, task.name, devB)).status).toBe(200)
  expect((await api(dev.page, 'tasks.get_task', { name: task.name })).assigned_to || null).toBeNull()

  // Desk's comment box points to FlowTask instead of writing a comment nobody there would see
  const res = await rawCall(emp.page, 'frappe.desk.form.utils.add_comment', {
    reference_doctype: 'FlowTask Task', reference_name: req.name, content: '<p>from Desk</p>', comment_email: users().emp_a.email, comment_by: 'Employee A',
  })
  expect(res.status).toBe(417)
  expect(JSON.stringify(res.body)).toContain('FlowTask')
  expect(JSON.stringify(await api(emp.page, 'comments.timeline', { task: req.name }))).not.toContain('from Desk')
  await Promise.all([emp.context.close(), dev.context.close()])
})
