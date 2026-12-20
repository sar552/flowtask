import { afterEach, beforeAll, describe, expect, it } from 'vitest'
import { defineComponent, h, ref } from 'vue'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { stubBrowser } from './helpers'
import Dialog from '@/components/ui/Dialog.vue'
import Popover from '@/components/ui/Popover.vue'

// F-04: Escape inside a picker that sits in a dialog closes the picker only. Before, the dialog
// closed too and Quick Create, the project dialog or the team dialog lost what was typed.
beforeAll(stubBrowser)
enableAutoUnmount(afterEach)
afterEach(() => {
  document.body.innerHTML = ''
})

function dialogWithPicker() {
  const closed = ref(0)
  const picker = ref<InstanceType<typeof Popover> | null>(null)
  const Host = defineComponent({
    setup: () => () =>
      h(Dialog, { open: true, label: 'New task', onClose: () => closed.value++ }, () =>
        h(Popover, { ref: picker }, { trigger: () => h('button', 'Assignee'), default: () => h('div', 'Dilnoza') }),
      ),
  })
  mount(Host, { attachTo: document.body })
  return { closed, picker }
}

const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))

describe('Escape in a dialog', () => {
  it('closes an open picker and leaves the dialog open', async () => {
    const { closed, picker } = dialogWithPicker()
    picker.value!.show()
    await flushPromises()
    expect(document.querySelector('[data-popover]')).not.toBeNull()

    escape()
    await flushPromises()

    expect(document.querySelector('[data-popover]')).toBeNull()
    expect(closed.value).toBe(0)
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
  })

  it('closes the dialog when no picker is open', async () => {
    const { closed } = dialogWithPicker()
    escape()
    await flushPromises()
    expect(closed.value).toBe(1)
  })
})
