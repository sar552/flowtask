import { getBoot } from './boot'

let messages: Record<string, string> = {}

export function setMessages(m: Record<string, string>) {
  messages = m || {}
}

/** Translates an English source string; {0}, {1}… are replaced by the arguments. */
export function __(text: string, ...args: (string | number | null | undefined)[]): string {
  let out = messages[text] || text
  args.forEach((a, i) => {
    out = out.split(`{${i}}`).join(a == null ? '' : String(a))
  })
  return out
}

export function lang(): string {
  try {
    return getBoot().lang
  } catch {
    return 'uz'
  }
}

/**
 * A count phrase: `one` for 1, `many` otherwise ("1 task", "3 tasks"). {0} is the number; any
 * further arguments fill {1}, {2}… Uzbek and Russian translate both forms as they need.
 */
export function count(n: number, one: string, many: string, ...rest: (string | number | null | undefined)[]): string {
  return __(n === 1 ? one : many, n, ...rest)
}
