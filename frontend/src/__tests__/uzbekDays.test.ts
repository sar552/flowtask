import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { bootAs, stubBrowser } from './helpers'

// A deadline in the coming week is shown by its weekday. Uzbek short names ("Pay", "Sesh") are not
// words people read as days, so Uzbek spells the day out; English and Russian keep their usual short
// form. The calendar's seven narrow columns keep short names in every language.
beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

const MONDAY_NOON = new Date('2026-12-21T07:00:00Z') // 12:00 in Tashkent

async function at(lang: string) {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(MONDAY_NOON)
  await bootAs('developer', 'dev@x.uz', { lang })
  return import('@/lib/dates')
}

describe('deadlines in the coming week', () => {
  it('Uzbek spells the weekday out', async () => {
    const { dueLabel, weekdayName } = await at('uz')
    expect(dueLabel('2026-12-23')).toBe('Chorshanba')
    expect(dueLabel('2026-12-24')).toBe('Payshanba')
    expect(dueLabel('2026-12-27')).toBe('Yakshanba')
    expect(dueLabel('2026-12-30')).toBe('30-dekabr')
    expect(weekdayName('2026-12-24', 'short')).toBe('Pay')
  })

  it('English and Russian keep the short form', async () => {
    expect((await at('en')).dueLabel('2026-12-24')).toBe('Thu')
    expect((await at('ru')).dueLabel('2026-12-24')).toBe('чт')
  })

  it('the deadline button and its menu use the full Uzbek names', async () => {
    await at('uz')
    const DuePicker = (await import('@/components/task/DuePicker.vue')).default
    const w = mount(DuePicker, { props: { date: '2026-12-24' }, attachTo: document.body })
    expect(w.text()).toContain('Payshanba')
    await w.find('button').trigger('click')
    await flushPromises()
    const menu = document.body.textContent || ''
    expect(menu).toContain('Dushanba')
    expect(menu).toContain('Seshanba')
    expect(menu).not.toMatch(/\b(Dush|Sesh|Pay)\b/)
  })
})
