import zlib from 'node:zlib'
import { expect, type Browser, type BrowserContextOptions, type Locator, type Page } from '@playwright/test'
import { users, type UserKey } from './env'

/** Logs the page's browser context in through Frappe's normal login endpoint. */
export async function login(page: Page, who: UserKey) {
  const u = users()[who]
  const res = await page.request.post('/api/method/login', { form: { usr: u.email, pwd: u.password } })
  expect(res.ok(), `login as ${who}`).toBeTruthy()
}

/** A separate browser session (own cookies) for one test user. */
export async function session(browser: Browser, who: UserKey, options: BrowserContextOptions = {}) {
  const context = await browser.newContext(options)
  const page = await context.newPage()
  await login(page, who)
  return { context, page }
}

export class ApiError extends Error {
  constructor(
    public status: number,
    public body: any,
  ) {
    super(`HTTP ${status}: ${JSON.stringify(body?.exception || body?._server_messages || body).slice(0, 300)}`)
  }
}

/** POSTs to a Frappe method in the page's own session, with its CSRF token, like the app does. */
export async function rawCall(page: Page, method: string, args: Record<string, unknown> = {}) {
  if (!page.url().includes('/flowtask')) await page.goto('/flowtask')
  await page.waitForFunction(() => !!document.getElementById('flowtask-boot'))
  return page.evaluate(
    async ({ method, args }) => {
      const boot = JSON.parse(document.getElementById('flowtask-boot')!.textContent!)
      const res = await fetch(`/api/method/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-Frappe-CSRF-Token': boot.csrf_token },
        body: JSON.stringify(args),
      })
      return { status: res.status, body: await res.json().catch(() => null) }
    },
    { method, args },
  )
}

/** Calls flowtask.api.<method> and returns its message; throws ApiError on an HTTP error. */
export async function api<T = any>(page: Page, method: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await rawCall(page, `flowtask.api.${method}`, args)
  if (res.status >= 400) throw new ApiError(res.status, res.body)
  return res.body?.message as T
}

/** A unique title, so reruns and parallel data never collide. */
export const unique = (text: string) => `${text} ${Date.now().toString(36)}`

/** A valid PNG of one colour, built in memory (an image Frappe can read and thumbnail). */
function png(width: number, height: number, [r, g, b]: [number, number, number]): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4)
    len.writeUInt32BE(data.length)
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
    const crc = Buffer.alloc(4)
    crc.writeUInt32BE(zlib.crc32(body))
    return Buffer.concat([len, body, crc])
  }
  const header = Buffer.alloc(13)
  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // RGB
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3).map((_, i) => [r, g, b][i % 3])])
  const pixels = zlib.deflateSync(Buffer.concat(Array.from({ length: height }, () => row)))
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', pixels), chunk('IEND', Buffer.alloc(0))])
}

/** A valid one-page PDF with a correct cross-reference table (Frappe parses uploaded PDFs). */
function pdf(): Buffer {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] >>',
  ]
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((o, i) => {
    offsets.push(Buffer.byteLength(body))
    body += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xref = Buffer.byteLength(body)
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`
  body += offsets.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')
  body += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
  return Buffer.from(body, 'latin1')
}

/** Small real files made in memory: nothing binary is kept in the repository. */
export const files = {
  png: (name = 'screenshot.png', color: [number, number, number] = [91, 91, 214]) => ({ name, mimeType: 'image/png', buffer: png(64, 40, color) }),
  pdf: (name = 'invoice.pdf') => ({ name, mimeType: 'application/pdf', buffer: pdf() }),
  xlsx: (name = 'report.xlsx') => ({ name, mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: Buffer.from('PK\u0003\u0004 e2e sheet') }),
  txt: (name = 'notes.txt') => ({ name, mimeType: 'text/plain', buffer: Buffer.from('e2e notes\n') }),
  exe: (name = 'tool.exe') => ({ name, mimeType: 'application/octet-stream', buffer: Buffer.from('MZ e2e') }),
}

/** Pastes files into the focused element the way a browser does for Ctrl+V of a screenshot. */
export async function pasteFiles(page: Page, list: { name: string; mimeType: string; buffer: Buffer }[]) {
  await page.evaluate(
    (items) => {
      const dt = new DataTransfer()
      for (const f of items) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.mimeType }))
      const target = document.activeElement || document.body
      target.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }))
    },
    list.map((f) => ({ name: f.name, mimeType: f.mimeType, b64: f.buffer.toString('base64') })),
  )
}

/** The page never scrolls sideways (a phone layout that overflows is broken). */
export async function noSidewaysScroll(page: Page) {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.scrollingElement!.scrollWidth, width: window.innerWidth }))
  expect(scroll, 'page width').toBeLessThanOrEqual(width + 1)
}

/** Saves a screenshot with the test's results; also into $FLOWTASK_E2E_SHOTS when that is set. */
export async function shot(page: Page, testInfo: { outputPath: (name: string) => string }, name: string, fullPage = false) {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`), fullPage })
  if (process.env.FLOWTASK_E2E_SHOTS) await page.screenshot({ path: `${process.env.FLOWTASK_E2E_SHOTS}/${name}.png`, fullPage })
}

/** Drops files on an element the way a browser does when files are dragged from the desktop. */
export async function dropFiles(target: Locator, list: { name: string; mimeType: string; buffer: Buffer }[]) {
  const data = await target.page().evaluateHandle(
    (items) => {
      const dt = new DataTransfer()
      for (const f of items) dt.items.add(new File([Uint8Array.from(atob(f.b64), (c) => c.charCodeAt(0))], f.name, { type: f.mimeType }))
      return dt
    },
    list.map((f) => ({ name: f.name, mimeType: f.mimeType, b64: f.buffer.toString('base64') })),
  )
  for (const type of ['dragenter', 'dragover', 'drop']) await target.dispatchEvent(type, { dataTransfer: data })
}
