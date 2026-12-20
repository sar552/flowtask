import { expect, test } from '@playwright/test'
import { api, rawCall, session, unique } from './helpers'

// HTTP level: an update that does not send `modified` cannot overwrite someone else's newer text
// (FlowTask API and Frappe REST alike); plain fields stay simple "set" calls.
test('an update without modified cannot overwrite newer text', async ({ browser }) => {
  const dev = await session(browser, 'dev_a')
  const mgr = await session(browser, 'mgr')
  const task = await api(dev.page, 'tasks.create_task', { values: { title: unique('E2E fresh'), description: 'first wording' } })
  await api(dev.page, 'tasks.get_task', { name: task.name })
  const current = await api(mgr.page, 'tasks.get_task', { name: task.name })
  await api(mgr.page, 'tasks.update_task', { name: task.name, values: { description: "manager's newer wording" }, modified: current.modified })

  const stale = await rawCall(dev.page, 'flowtask.api.tasks.update_task', { name: task.name, values: { description: 'from the old copy' } })
  expect(stale.status).toBe(417)
  expect(JSON.stringify(stale.body)).toContain('TimestampMismatchError')

  await api(dev.page, 'tasks.update_task', { name: task.name, values: { priority: 'High' } })
  // that save showed the developer the current text; the manager now changes it once more
  const again = await api(mgr.page, 'tasks.get_task', { name: task.name })
  await api(mgr.page, 'tasks.update_task', { name: task.name, values: { description: "manager's second wording" }, modified: again.modified })

  const rest = await dev.page.evaluate(async (name) => {
    const boot = JSON.parse(document.getElementById('flowtask-boot')!.textContent!)
    const res = await fetch(`/api/resource/FlowTask Task/${name}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Frappe-CSRF-Token': boot.csrf_token },
      body: JSON.stringify({ description: 'stale REST text' }),
    })
    return res.status
  }, task.name)
  expect(rest).toBe(417)

  const after = await api(mgr.page, 'tasks.get_task', { name: task.name })
  expect(after.description).toBe("manager's second wording")
  expect(after.priority).toBe('High')
  await dev.context.close()
  await mgr.context.close()
})
