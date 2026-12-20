import type { Boot } from './types'

let boot: Boot | null = null

/** The server embeds the boot data in the page; `yarn dev` asks the API for it instead. */
export async function loadBoot(): Promise<Boot> {
  const el = document.getElementById('flowtask-boot')
  try {
    if (el?.textContent && !el.textContent.includes('{{')) boot = JSON.parse(el.textContent) as Boot
  } catch {
    boot = null
  }
  if (!boot) {
    const res = await fetch('/api/method/flowtask.www.flowtask.get_boot_api', { credentials: 'include' })
    if (res.status === 403 || res.status === 401) {
      window.location.href = '/login?redirect-to=' + encodeURIComponent(location.pathname)
      throw new Error('login required')
    }
    boot = (await res.json()).message as Boot
  }
  return boot
}

export function getBoot(): Boot {
  if (!boot) throw new Error('boot not loaded')
  return boot
}
