import { readonly, ref, type Ref } from 'vue'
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

const todayRef = ref('')
let ticking = false
/** Today's date that moves at midnight in the user's time zone, for a tab left open overnight.
 *  One shared clock: a minute's check costs nothing and needs no server call. */
export function useToday(): Readonly<Ref<string>> {
  if (!ticking) {
    ticking = true
    todayRef.value = today()
    const check = () => {
      const d = today()
      if (d !== todayRef.value) todayRef.value = d
    }
    window.setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
  }
  return readonly(todayRef)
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

// Browsers ship no Uzbek month or weekday names (Chrome prints "M12"), so Uzbek uses its own.
const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']
const UZ_DAYS = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba']
const UZ_DAYS_SHORT = ['Dush', 'Sesh', 'Chor', 'Pay', 'Jum', 'Shan', 'Yak']

function parts(day: string): [number, number, number] {
  const [y, m, d] = day.split('-').map(Number)
  return [y, m, d]
}

export function formatDay(day: string, withYear = false): string {
  const [y, m, d] = parts(day)
  const showYear = withYear || y !== Number(today().slice(0, 4))
  if (lang() === 'uz') return `${d}-${UZ_MONTHS[m - 1]}` + (showYear ? `, ${y}` : '')
  const opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', timeZone: 'UTC' }
  if (showYear) opts.year = 'numeric'
  return new Intl.DateTimeFormat(locale(), opts).format(new Date(Date.UTC(y, m - 1, d)))
}

export function formatDateTime(s: string): string {
  const moment = toMoment(s)
  if (lang() === 'uz') {
    const time = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz() }).format(moment)
    return `${formatDay(isoDay(moment))}, ${time}`
  }
  return new Intl.DateTimeFormat(locale(), {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: tz(),
  }).format(moment)
}

export function weekdayName(day: string, style: 'long' | 'short' = 'long'): string {
  if (lang() === 'uz') return (style === 'long' ? UZ_DAYS : UZ_DAYS_SHORT)[weekday(day)]
  const [y, m, d] = parts(day)
  return new Intl.DateTimeFormat(locale(), { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d)))
}

/** A day of the coming week by name. Uzbek short names ("Pay", "Sesh") are not read as days, so Uzbek
 * spells the day out; English and Russian keep their short form. Calendar columns use weekdayName(d, 'short'). */
export function nearDayName(day: string): string {
  return weekdayName(day, lang() === 'uz' ? 'long' : 'short')
}

export function monthName(day: string): string {
  const [y, m] = parts(day)
  if (lang() === 'uz') return `${UZ_MONTHS[m - 1][0].toUpperCase()}${UZ_MONTHS[m - 1].slice(1)} ${y}`
  return new Intl.DateTimeFormat(locale(), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1)))
}

/** Short due label: Today, Tomorrow, weekday within a week, else the date. */
export function dueLabel(day: string | null | undefined): string {
  if (!day) return ''
  const d = diffDays(day, today())
  if (d === 0) return __('Today')
  if (d === 1) return __('Tomorrow')
  if (d === -1) return __('Yesterday')
  if (d > 1 && d < 7) return nearDayName(day)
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
