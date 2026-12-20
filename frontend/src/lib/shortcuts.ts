import { onBeforeUnmount, onMounted } from 'vue'

type Handler = (e: KeyboardEvent) => void | boolean

export function isTyping(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null
  if (!t) return false
  const tag = t.tagName
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || t.isContentEditable
}

export const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
export const modKey = isMac ? '⌘' : 'Ctrl'

/**
 * Registers keyboard shortcuts while the component is mounted. Keys: 'c', '/', '?', 'j',
 * 'mod+k', 'mod+enter', 'escape'. Plain keys never fire while the user is typing.
 */
export function useShortcuts(map: Record<string, Handler>) {
  const onKey = (e: KeyboardEvent) => {
    const mod = e.metaKey || e.ctrlKey
    const key = e.key.toLowerCase()
    const combo = (mod ? 'mod+' : '') + (key === ' ' ? 'space' : key)
    const handler = map[combo]
    if (!handler) return
    if (!mod && key !== 'escape' && isTyping(e)) return
    if (e.altKey) return
    const result = handler(e)
    if (result !== false) e.preventDefault()
  }
  onMounted(() => window.addEventListener('keydown', onKey))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
}
