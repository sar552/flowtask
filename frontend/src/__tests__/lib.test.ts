import { describe, expect, it } from 'vitest'
import { escapeHtml, fileSize, initials, plainText, renderRich } from '@/lib/text'
import { addDays, clock, diffDays, formatDay, isOverdue, minutesLabel, monthName, weekday, weekdayName } from '@/lib/dates'
import { canMove, STATUSES } from '@/lib/meta'
import { __, setMessages } from '@/lib/i18n'
import { keyName } from '@/lib/shortcuts'

describe('renderRich', () => {
  it('escapes markup before adding its own marks', () => {
    const html = renderRich('<img src=x onerror=alert(1)> **bold** `a<b`')
    expect(html).not.toContain('<img')
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;')
    expect(html).toContain('<strong>bold</strong>')
    expect(html).toContain('<code>a&lt;b</code>')
  })

  it('links only http(s) urls and trims trailing punctuation', () => {
    expect(renderRich('see javascript:alert(1)')).not.toContain('<a ')
    const html = renderRich('see https://example.com/a?b=1.')
    expect(html).toContain('<a href="https://example.com/a?b=1" target="_blank" rel="noopener noreferrer nofollow">')
    expect(html.endsWith('</a>.')).toBe(true)
  })

  it('cannot break out of an attribute with quotes in a url', () => {
    const html = renderRich('https://e.com/"onmouseover="alert(1)')
    expect(html).not.toContain('"onmouseover=')
  })

  it('renders mentions with the known full name, escaped', () => {
    const users = { 'a@x.uz': { name: 'a@x.uz', full_name: '<Ali>', image: null } } as any
    expect(renderRich('hi @[Ali](a@x.uz)', users)).toBe('hi <span class="mention">@&lt;Ali&gt;</span>')
    expect(plainText('hi @[Ali](a@x.uz)', users)).toBe('hi @<Ali>')
  })

  it('keeps line breaks and handles empty input', () => {
    expect(renderRich('a\nb')).toBe('a<br>b')
    expect(renderRich(null)).toBe('')
  })
})

describe('small text helpers', () => {
  it('escapeHtml covers quotes', () => expect(escapeHtml(`"'&`)).toBe('&quot;&#39;&amp;'))
  it('initials', () => {
    expect(initials('Test User')).toBe('TU')
    expect(initials('ali.valiyev@company.uz')).toBe('AV')
    expect(initials('')).toBe('?')
  })
  it('fileSize', () => {
    expect(fileSize(512)).toBe('512 B')
    expect(fileSize(2048)).toBe('2 KB')
    expect(fileSize(3 * 1024 * 1024)).toBe('3.0 MB')
  })
})

describe('dates', () => {
  it('adds and diffs days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29')
    expect(diffDays('2027-01-01', '2026-12-31')).toBe(1)
  })
  it('weeks start on Monday', () => {
    expect(weekday('2026-12-21')).toBe(0) // Monday
    expect(weekday('2026-12-20')).toBe(6) // Sunday
  })
  it('closed tasks are never overdue', () => {
    expect(isOverdue('2000-01-01')).toBe(true)
    expect(isOverdue('2000-01-01', 'Done')).toBe(false)
    expect(isOverdue('2000-01-01', 'Cancelled')).toBe(false)
    expect(isOverdue(null)).toBe(false)
  })
  it('Uzbek (the default without a boot) gets real month and weekday names', () => {
    expect(formatDay('2025-03-08')).toBe('8-mart, 2025')
    expect(formatDay('2026-12-18', true)).toBe('18-dekabr, 2026')
    expect(weekdayName('2026-12-23', 'short')).toBe('Chor')
    expect(weekdayName('2026-12-20')).toBe('Yakshanba')
    expect(monthName('2026-12-01')).toBe('Dekabr 2026')
  })
  it('formats durations', () => {
    expect(minutesLabel(45)).toBe('45m')
    expect(minutesLabel(120)).toBe('2h')
    expect(minutesLabel(135)).toBe('2h 15m')
    expect(clock(59)).toBe('0:59')
    expect(clock(3725)).toBe('1:02:05')
  })
})

describe('status moves (mirror of the server rules)', () => {
  it('Done can only be reopened, Cancelled only goes back to Inbox or To Do', () => {
    expect(canMove('Done', 'Cancelled')).toBe(false)
    expect(canMove('Done', 'In Progress')).toBe(true)
    expect(canMove('Cancelled', 'Done')).toBe(false)
    expect(canMove('Cancelled', 'Inbox')).toBe(true)
  })
  it('staying in place is always allowed', () => {
    for (const s of STATUSES) expect(canMove(s, s)).toBe(true)
  })
})

describe('translations', () => {
  it('falls back to English and fills placeholders', () => {
    setMessages({ 'Created {0} by {1}': '{1} tomonidan {0} yaratilgan' })
    expect(__('Created {0} by {1}', 'kecha', 'Ali')).toBe('Ali tomonidan kecha yaratilgan')
    expect(__('Untranslated {0}', 3)).toBe('Untranslated 3')
    setMessages({})
  })
})

describe('shortcut keys on a Russian keyboard layout (F-23)', () => {
  const key = (k: string, code: string, shiftKey = false) => keyName(new KeyboardEvent('keydown', { key: k, code, shiftKey }))
  it('reads the physical letter key when the layout types Cyrillic', () => {
    expect(key('с', 'KeyC')).toBe('c')
    expect(key('о', 'KeyJ')).toBe('j')
    expect(key('л', 'KeyK')).toBe('k')
    expect(key('ч', 'KeyX')).toBe('x')
  })
  it('reads the slash key as / and with Shift as ?, where the Russian layout types . and ,', () => {
    expect(key('.', 'Slash')).toBe('/')
    expect(key(',', 'Slash', true)).toBe('?')
    expect(key('/', 'Slash')).toBe('/')
    expect(key('?', 'Slash', true)).toBe('?')
  })
  it('leaves the full stop of a Latin layout alone', () => {
    expect(key('.', 'Period')).toBe('.')
    expect(key('ю', 'Period')).toBe('ю')
  })
  it('keeps Latin keys and named keys as they are', () => {
    expect(key('c', 'KeyC')).toBe('c')
    expect(key('Escape', 'Escape')).toBe('escape')
    expect(key(' ', 'Space')).toBe('space')
  })
})
