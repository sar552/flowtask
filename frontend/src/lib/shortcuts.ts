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
/**
 * The key as a Latin keyboard would name it. On a Russian (or other non-Latin) layout
 * `e.key` is a Cyrillic letter, so letters and the slash key fall back to the physical key.
 */
export function keyName(e: KeyboardEvent): string {
  const key = (e.key || '').toLowerCase()
  // The Russian layout types "." and "," on the slash key.
  if (e.code === 'Slash' && (key === '.' || key === ',')) return e.shiftKey ? '?' : '/'
  if (key.length !== 1 || /[\x20-\x7e]/.test(key)) return key === ' ' ? 'space' : key
  const letter = /^Key([A-Z])$/.exec(e.code || '')
  if (letter) return letter[1].toLowerCase()
  if (e.code === 'Slash') return e.shiftKey ? '?' : '/'
  return key
}

export function useShortcuts(map: Record<string, Handler>) {
  const onKey = (e: KeyboardEvent) => {
    // A menu, dialog or field that already handled the key keeps it.
    if (e.defaultPrevented) return
    const mod = e.metaKey || e.ctrlKey
    const key = keyName(e)
    const combo = (mod ? 'mod+' : '') + key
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
