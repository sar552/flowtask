/** Task IDs come from the FlowTask Task naming series, FT-.##### */
const PREFIX = 'FT-'
const DIGITS = 5

/**
 * Reads a task ID the way people type or paste it: "12", "ft12", "FT-12", or a link to the
 * task. Anything that is not recognisably a task ID is returned trimmed and upper-cased,
 * for the server to judge.
 */
export function normalizeTaskId(input: string): string {
  const text = (input || '').trim()
  if (!text) return ''
  const fromLink = /FT-?(\d+)\b/i.exec(text)
  const digits = /^\d+$/.test(text) ? text : fromLink?.[1]
  if (digits) return PREFIX + digits.padStart(DIGITS, '0')
  return text.toUpperCase()
}
