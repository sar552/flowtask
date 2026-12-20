import { getBoot } from './boot'
import { __, lang } from './i18n'

const DAY = 86400000

function tz(): string {
  try {
    return getBoot().timezone || Intl.DateTimeFormat().resolvedOptions().timeZone
  } catch {
    return Intl.DateTimeFormat().resolvedOptions().timeZone
  }
}

function locale(): string {
  return ({ uz: 'uz-Latn-UZ', ru: 'ru-RU', en: 'en-GB' } as Record<string, string>)[lang()] || 'en-GB'
}

/** YYYY-MM-DD for a moment, in the user's time zone. */
export function isoDay(d: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz(), year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
  return parts
}

export function today(): string {
  return isoDay(new Date())
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d) + n * DAY)
  return dt.toISOString().slice(0, 10)
}

export function diffDays(a: string, b: string): number {
  const pa = a.split('-').map(Number)
  const pb = b.split('-').map(Number)
  return Math.round((Date.UTC(pa[0], pa[1] - 1, pa[2]) - Date.UTC(pb[0], pb[1] - 1, pb[2])) / DAY)
}

export function weekday(day: string): number {
  const [y, m, d] = day.split('-').map(Number)
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7 // Monday = 0
}

let serverOffsetMs: number | null = null

/** Server datetimes are naive, in the site's zone; we anchor them on the boot's server_now. */
function serverOffset(): number {
  if (serverOffsetMs === null) {
    try {
      serverOffsetMs = Date.now() - naive(getBoot().server_now)
    } catch {
      serverOffsetMs = 0
    }
  }
  return serverOffsetMs
}

function naive(s: string): number {
  const [d, t = '00:00:00'] = s.replace('T', ' ').split(' ')
  const [y, m, dd] = d.split('-').map(Number)
  const [hh, mi, ss] = t.split(':').map((x) => parseFloat(x))
  return Date.UTC(y, m - 1, dd, hh || 0, mi || 0, Math.floor(ss || 0))
}

/** Converts a server datetime string to a real moment. */
export function toMoment(s: string): Date {
  return new Date(naive(s) + serverOffset())
}

export function relative(s: string | null | undefined): string {
  if (!s) return ''
  const ms = Date.now() - toMoment(s).getTime()
  const min = Math.round(ms / 60000)
  if (min < 1) return __('just now')
  if (min < 60) return __('{0} min ago', min)
  const h = Math.round(min / 60)
  if (h < 24) return __('{0} h ago', h)
  const day = isoDay(toMoment(s))
  const d = diffDays(today(), day)
  if (d === 1) return __('Yesterday')
  if (d < 7) return __('{0} days ago', d)
  return formatDay(day)
}

export function formatDay(day: string, withYear = false): string {
  const [y, m, d] = day.split('-').map(Number)
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC' }
  if (withYear || y !== Number(today().slice(0, 4))) opts.year = 'numeric'
  return new Intl.DateTimeFormat(locale(), opts).format(new Date(Date.UTC(y, m - 1, d)))
}

export function formatDateTime(s: string): string {
  return new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz(),
  }).format(toMoment(s))
}

export function weekdayName(day: string, style: 'long' | 'short' = 'long'): string {
  const [y, m, d] = day.split('-').map(Number)
  return new Intl.DateTimeFormat(locale(), { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

export function monthName(day: string): string {
  const [y, m] = day.split('-').map(Number)
  return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
}

/** Short due label: Today, Tomorrow, weekday within a week, else the date. */
export function dueLabel(day: string | null | undefined): string {
  if (!day) return ''
  const d = diffDays(day, today())
  if (d === 0) return __('Today')
  if (d === 1) return __('Tomorrow')
  if (d === -1) return __('Yesterday')
  if (d > 1 && d < 7) return weekdayName(day, 'short')
  return formatDay(day)
}

export function isOverdue(day: string | null | undefined, status?: string): boolean {
  if (!day || status === 'Done' || status === 'Cancelled') return false
  return day < today()
}

export function minutesLabel(min: number | null | undefined): string {
  const m = Math.max(0, Math.round(min || 0))
  if (m < 60) return __('{0}m', m)
  const h = Math.floor(m / 60)
  const r = m % 60
  return r ? __('{0}h {1}m', h, r) : __('{0}h', h)
}

export function clock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return (h ? `${h}:${String(m).padStart(2, '0')}` : `${m}`) + `:${String(ss).padStart(2, '0')}`
}
