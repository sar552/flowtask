import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser, testRouter } from './helpers'

// Someone who opened FlowTask from the main Frappe/ERPNext system (a Desk user) has a visible way
// back to it; an employee without Desk access is not sent to a page that would refuse them.
beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => (document.body.innerHTML = ''))

async function mountSidebar(desk: 0 | 1) {
  await bootAs('requester', 'emp@x.uz')
  const boot = JSON.parse(document.getElementById('flowtask-boot')!.textContent!)
  boot.user.desk = desk
  document.getElementById('flowtask-boot')!.textContent = JSON.stringify(boot)
  vi.resetModules()
  await (await import('@/lib/boot')).loadBoot()
  const Sidebar = (await import('@/components/layout/Sidebar.vue')).default
  const router = await testRouter()
  return mount(Sidebar, { global: { plugins: [router], stubs: { teleport: true, ProjectDialog: true } }, attachTo: document.body })
}

async function mountHeader(desk: 0 | 1) {
  await bootAs('developer', 'dev@x.uz', { user: { name: 'dev@x.uz', full_name: 'Dev', image: null, email: 'dev@x.uz', level: 'developer', desk } })
  const PageHeader = (await import('@/components/layout/PageHeader.vue')).default
  const router = await testRouter()
  return mount(PageHeader, { props: { title: 'Inbox' }, global: { plugins: [router] }, attachTo: document.body })
}

describe('way back to the main system', () => {
  it('a Desk user sees a back arrow at the top of the sidebar', async () => {
    const w = await mountSidebar(1)
    const link = w.find('a[href="/desk"]')
    expect(link.exists()).toBe(true)
    expect(link.attributes('aria-label')).toBe('Back to the main system')
    expect(link.attributes('title')).toBe('Back to the main system')
    expect(link.find('svg').exists(), 'the arrow icon renders').toBe(true)
  })

  it('an employee without Desk access gets no such link', async () => {
    const w = await mountSidebar(0)
    expect(w.find('a[href="/desk"]').exists()).toBe(false)
  })

  it('the account menu also offers it to a Desk user', async () => {
    await mountHeader(1)
    document.querySelector<HTMLButtonElement>('button[aria-label^="Account"]')!.click()
    await flushPromises()
    const item = [...document.querySelectorAll<HTMLElement>('[role=menuitem], [role=option], a, button')].find((e) => e.textContent?.trim() === 'Back to the main system')
    expect(item).toBeTruthy()
  })
})
