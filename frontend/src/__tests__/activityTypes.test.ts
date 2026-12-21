import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { bootAs } from './helpers'
import doctype from '../../../flowtask/flowtask/doctype/flowtask_activity/flowtask_activity.json'
import uzPo from '../../../flowtask/locale/uz.po?raw'
import ruPo from '../../../flowtask/locale/ru.po?raw'

// The server's own list of history kinds: a kind added there without a line here fails this test.
const KINDS: string[] = (doctype.fields as any[]).find((f) => f.fieldname === 'activity_type').options.split('\n').filter(Boolean)

/** msgid → msgstr of a .po file (single-line entries, as ours are). */
function po(lang: string): Record<string, string> {
  const out: Record<string, string> = {}
  const unq = (s: string) => JSON.parse(s)
  let id: string | null = null
  for (const line of (lang === 'uz' ? uzPo : ruPo).split('\n')) {
    if (line.startsWith('msgid ')) id = unq(line.slice(6))
    else if (line.startsWith('msgstr ') && id) {
      const str = unq(line.slice(7))
      if (str) out[id] = str
      id = null
    }
  }
  return out
}

const who = (u: string) => ({ 'dev@x.uz': 'Bekzod', 'emp@x.uz': 'Aziza' })[u] || u
const project = (p: string) => p
const sample = (kind: string) => ({ activity_type: kind, from_value: 'emp@x.uz', to_value: kind === 'Estimate' ? '90' : kind === 'Start Date' || kind === 'Due Date' ? '2026-12-24' : 'dev@x.uz' })

describe('history lines', () => {
  beforeEach(() => bootAs('developer'))
  afterEach(async () => (await import('@/lib/i18n')).setMessages({}))

  it('describes every kind the server writes, never the raw kind name', async () => {
    const { describeActivity } = await import('@/lib/activity')
    expect(KINDS.length).toBeGreaterThanOrEqual(30)
    const raw = KINDS.filter((k) => describeActivity(sample(k), who, project) === k)
    expect(raw).toEqual([])
  })

  it.each(['uz', 'ru'])('every kind is translated in %s', async (lang) => {
    const { describeActivity } = await import('@/lib/activity')
    const { setMessages } = await import('@/lib/i18n')
    const english = Object.fromEntries(KINDS.map((k) => [k, describeActivity(sample(k), who, project)]))
    setMessages(po(lang))
    const untranslated = KINDS.filter((k) => describeActivity(sample(k), who, project) === english[k])
    expect(untranslated).toEqual([])
  })

  it('names people, files, times and dates instead of raw values', async () => {
    const { describeActivity } = await import('@/lib/activity')
    const d = (activity_type: string, to_value: string | null, from_value: string | null = null) => describeActivity({ activity_type, to_value, from_value }, who, project)
    expect(d('Followers', 'dev@x.uz, emp@x.uz')).toBe('added followers: Bekzod, Aziza')
    expect(d('Followers', null, 'emp@x.uz')).toBe('removed followers: Aziza')
    expect(d('Requester', 'emp@x.uz')).toBe('changed the requester to Aziza')
    expect(d('Attachment Added', 'buyurtma-xato.png')).toBe('attached buyurtma-xato.png')
    expect(d('Attachment Removed', 'old.pdf')).toBe('removed the file old.pdf')
    expect(d('Estimate', '90')).toBe('set the estimate to 1h 30m')
    expect(d('Estimate', null)).toBe('removed the estimate')
    expect(d('Visibility', 'Private')).toBe('changed the visibility to Private')
    expect(d('Parent', 'FT-00012')).toBe('made it a subtask of FT-00012')
    expect(d('Parent', null)).toBe('made it a standalone task')
    expect(d('Checklist', '2/3', '1/3')).toBe('updated the checklist (2/3)')
    expect(d('Tags', 'urgent', null)).toBe('added tags: urgent')
    expect(d('Tags', null, 'old')).toBe('removed tags: old')
    expect(d('Description', null)).toBe('edited the description')
    expect(d('Team', null)).toBe('removed it from the team')
    expect(d('Department', 'Sales')).toBe('set the department to Sales')
  })
})
