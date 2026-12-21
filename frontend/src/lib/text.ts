import type { UserCard } from './types'

const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ESC[c])
}

const MENTION = /@\[([^\]\n]{1,80})\]\(([^)\s]{1,140})\)/g

/**
 * Safe rich text: everything is escaped first, then a small set of marks is added back:
 * **bold**, `code`, http(s) links, @mentions and line breaks.
 */
export function renderRich(text: string | null | undefined, users: Record<string, UserCard> = {}): string {
  if (!text) return ''
  const mentions: string[] = []
  let s = text.replace(MENTION, (_m, label: string, user: string) => {
    mentions.push(`<span class="mention">@${escapeHtml(users[user]?.full_name || label)}</span>`)
    return `\u0000${mentions.length - 1}\u0000`
  })
  s = escapeHtml(s)
  s = s.replace(/`([^`\n]{1,200})`/g, '<code>$1</code>')
  s = s.replace(/\*\*([^*\n]{1,300})\*\*/g, '<strong>$1</strong>')
  s = s.replace(/(^|[\s(])(https?:\/\/[^\s<]{3,500})/g, (_m, pre: string, url: string) => {
    const clean = url.replace(/[.,;:!?)]+$/, '')
    const rest = url.slice(clean.length)
    return `${pre}<a href="${clean}" target="_blank" rel="noopener noreferrer nofollow">${clean}</a>${rest}`
  })
  s = s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => mentions[Number(i)] || '')
  return s.replace(/\n/g, '<br>')
}

/** Plain text for previews (mentions become @Name). */
export function plainText(text: string | null | undefined, users: Record<string, UserCard> = {}): string {
  return (text || '').replace(MENTION, (_m, label: string, user: string) => '@' + (users[user]?.full_name || label))
}

export function initials(name: string): string {
  const parts = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean)
  return ((parts[0]?.[0] || '?') + (parts[1]?.[0] || '')).toUpperCase()
}

export function hue(seed: string): number {
  let h = 0
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) % 360
  return h
}

/** Relative luminance of an hsl() colour (WCAG 2). */
function luminance(h: number, s: number, l: number): number {
  const a = s * Math.min(l, 1 - l)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))
  }
  const lin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  return 0.2126 * lin(f(0)) + 0.7152 * lin(f(8)) + 0.0722 * lin(f(4))
}

const avatarColors = new Map<number, string>()

/**
 * Background for white initials: the brightest lightness (at most 50%) that still gives
 * white text a 4.5:1 contrast. Yellows and greens need a darker shade than blues.
 */
export function avatarColor(h: number): string {
  const hh = ((Math.round(h) % 360) + 360) % 360
  let c = avatarColors.get(hh)
  if (!c) {
    let l = 50
    while (l > 20 && 1.05 / (luminance(hh, 0.55, l / 100) + 0.05) < 4.6) l -= 2
    c = `hsl(${hh} 55% ${l}%)`
    avatarColors.set(hh, c)
  }
  return c
}

export function fileSize(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function isImage(name: string): boolean {
  return /\.(png|jpe?g|gif|webp|svg|bmp)$/i.test(name)
}

/** Voice messages and other sound files: played in place instead of opened. */
export function isAudio(name: string): boolean {
  return /\.(webm|ogg|oga|opus|m4a|mp3|wav|aac)$/i.test(name)
}
