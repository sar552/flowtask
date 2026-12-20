import { describe, expect, it } from 'vitest'
// Reads the real design tokens, so a later palette change cannot quietly break contrast.
import css from '@/styles/main.css?raw'

function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(selector + ' {')
  const body = css.slice(start, css.indexOf('}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*(#[0-9a-f]{6})/gi)].map((m) => [m[1], m[2]]))
}
function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

describe('text contrast (WCAG AA, 4.5:1 for normal text)', () => {
  for (const [theme, selector] of [['light', ':root'], ['dark', ":root[data-theme='dark']"]] as const) {
    const t = tokens(selector)
    for (const text of ['text', 'text-2', 'text-3']) {
      for (const bg of ['bg', 'sidebar']) {
        it(`${theme}: --${text} on --${bg}`, () => {
          expect(contrast(t[text], t[bg])).toBeGreaterThanOrEqual(4.5)
        })
      }
    }
    it(`${theme}: metadata (--text-3) is readable on grey surfaces too`, () => {
      expect(contrast(t['text-3'], t.surface)).toBeGreaterThanOrEqual(4.5)
    })
  }
})

describe('status words (warning and success text) are readable', () => {
  for (const [theme, selector] of [['light', ':root'], ['dark', ":root[data-theme='dark']"]] as const) {
    const t = tokens(selector)
    for (const word of ['warning-text', 'success-text']) {
      it(`${theme}: --${word} on --bg and --surface`, () => {
        expect(t[word], `--${word} is defined for ${theme}`).toBeTruthy()
        expect(contrast(t[word], t.bg)).toBeGreaterThanOrEqual(4.5)
        expect(contrast(t[word], t.surface)).toBeGreaterThanOrEqual(4.5)
      })
    }
  }
  it('the warning and success utilities use the readable shades', () => {
    expect(css).toMatch(/--color-warning:\s*var\(--warning-text\)/)
    expect(css).toMatch(/--color-success:\s*var\(--success-text\)/)
  })
})
