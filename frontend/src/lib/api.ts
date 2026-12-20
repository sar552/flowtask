import { ref } from 'vue'
import { getBoot } from './boot'
import { __ } from './i18n'
import type { FileInfo } from './types'

export const offline = ref(false)
/** Set once the server says this browser is no longer signed in (or its token is stale). */
export const sessionEnded = ref(false)

let sessionCheck: Promise<boolean> | null = null
/** A 403 is either a real refusal or a session that has ended; ask the server which, once. */
function sessionIsGone(): Promise<boolean> {
  sessionCheck ||= fetch('/api/method/frappe.auth.get_logged_user', { credentials: 'include', headers: { Accept: 'application/json' } })
    .then(async (r) => !r.ok || (await r.json().catch(() => null))?.message === 'Guest')
    .catch(() => false)
    .finally(() => window.setTimeout(() => (sessionCheck = null), 5000))
  return sessionCheck
}
function endedError(status: number) {
  sessionEnded.value = true
  return new ApiError(__('Your session has ended. Sign in again, then reload this page.'), 'SessionExpired', status)
}

export class ApiError extends Error {
  type: string
  status: number
  constructor(message: string, type = 'Error', status = 0) {
    super(message)
    this.type = type
    this.status = status
  }
  get conflict() {
    return this.type === 'TimestampMismatchError'
  }
  get forbidden() {
    return this.type === 'PermissionError' || this.status === 403
  }
  get missing() {
    return this.type === 'DoesNotExistError' || this.status === 404
  }
}

function serverMessage(data: any): string {
  // Frappe puts user-facing messages in _server_messages (JSON list of JSON objects)
  try {
    if (data?._server_messages) {
      const list = JSON.parse(data._server_messages).map((m: string) => {
        try {
          return JSON.parse(m).message
        } catch {
          return m
        }
      })
      const text = list.filter(Boolean).join('\n')
      if (text) return stripTags(text)
    }
  } catch {
    /* fall through */
  }
  if (data?.message && typeof data.message === 'string') return stripTags(data.message)
  return ''
}

function stripTags(html: string): string {
  // parsed in an inert document: markup in a server message never reaches the page (no image loads, no handlers)
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return (doc.body.textContent || '').trim()
}

const POST_ONLY = /\.(create_task|update_task|task_action|bulk_update|move_task|reorder_day|set_tags|remove_attachment|add_comment|edit_comment|save_project|save_team|save_task_type|save_settings|start_timer|stop_timer|add_entry|delete_entry|save_preferences|mark_read|save_view|delete_view|notify_new_request|update_entry)$/

/**
 * After the user signed in again (in another tab), carry on with the new session's token,
 * keeping everything on the page. If a different person signed in, reload instead, so
 * nobody keeps working under someone else's name. Resolves false while still signed out.
 */
export async function refreshSession(): Promise<boolean> {
  try {
    const info = await call<{ user: string; csrf_token: string }>('account.session_token')
    const boot = getBoot()
    if (info.user !== boot.user.name) {
      window.location.reload()
      return false
    }
    boot.csrf_token = info.csrf_token
    sessionEnded.value = false
    return true
  } catch {
    sessionEnded.value = true
    return false
  }
}

/** Ends the Frappe session and goes to the login page (back to FlowTask after signing in). */
export async function logout() {
  try {
    await fetch('/api/method/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { Accept: 'application/json', 'X-Frappe-CSRF-Token': getBoot().csrf_token },
    })
  } catch {
    /* offline: the login page still clears the screen */
  }
  window.location.href = '/login?redirect-to=' + encodeURIComponent('/flowtask')
}

/** Calls a whitelisted method under flowtask.api, e.g. call('tasks.list_tasks', {...}). */
export async function call<T = any>(method: string, args: Record<string, any> = {}): Promise<T> {
  const boot = getBoot()
  const path = method.includes('.') && method.startsWith('flowtask') ? method : `flowtask.api.${method}`
  const post = POST_ONLY.test(path)
  const params: Record<string, string> = { _lang: boot.lang }
  for (const [k, v] of Object.entries(args)) {
    if (v === undefined) continue
    params[k] = typeof v === 'string' ? v : JSON.stringify(v)
  }
  let res: Response
  try {
    if (post) {
      res = await fetch(`/api/method/${path}`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'X-Frappe-CSRF-Token': boot.csrf_token,
        },
        body: JSON.stringify(params),
      })
    } else {
      res = await fetch(`/api/method/${path}?${new URLSearchParams(params)}`, {
        credentials: 'include',
        headers: { Accept: 'application/json' },
      })
    }
  } catch {
    offline.value = true
    throw new ApiError(__('No connection to the server'), 'NetworkError', 0)
  }
  offline.value = false
  let data: any = null
  try {
    data = await res.json()
  } catch {
    data = null
  }
  if (!res.ok) {
    // Never navigate away here: that would throw away what the user is typing.
    if (res.status === 401 || data?.exc_type === 'CSRFTokenError') throw endedError(res.status)
    if (res.status === 403 && (await sessionIsGone())) throw endedError(res.status)
    const type = data?.exc_type || (res.status === 403 ? 'PermissionError' : res.status === 404 ? 'DoesNotExistError' : 'Error')
    const message = serverMessage(data) || defaultMessage(res.status)
    throw new ApiError(message, type, res.status)
  }
  return data?.message as T
}

function defaultMessage(status: number): string {
  if (status === 403) return __('You do not have permission to do this')
  if (status === 404) return __('Not found')
  if (status === 417) return __('Please check the entered values')
  return __('Something went wrong. Please try again.')
}

/**
 * Uploads one private file to a task, comment or internal note through FlowTask's own endpoint,
 * which checks access to that document and the allowed types. Abort with `signal`.
 */
export function upload(
  file: File,
  target: { doctype: string; docname: string },
  onProgress?: (pct: number) => void,
  signal?: AbortSignal,
): Promise<FileInfo> {
  const boot = getBoot()
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('doctype', target.doctype)
  form.append('docname', target.docname)
  form.append('_lang', boot.lang)
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new ApiError(__('Upload cancelled'), 'AbortError'))
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/method/flowtask.api.files.upload')
    xhr.withCredentials = true
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.setRequestHeader('X-Frappe-CSRF-Token', boot.csrf_token)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100))
    const onAbort = () => xhr.abort()
    signal?.addEventListener('abort', onAbort, { once: true })
    xhr.onload = () => {
      signal?.removeEventListener('abort', onAbort)
      offline.value = false
      let data: any = null
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.message) return resolve(data.message)
      if (xhr.status === 401 || data?.exc_type === 'CSRFTokenError') {
        // no redirect here: that would lose the files and the text the user is sending
        sessionEnded.value = true
        return reject(new ApiError(__('Your session has ended. Sign in again, then press Retry.'), 'SessionExpired', xhr.status))
      }
      if (xhr.status === 413) return reject(new ApiError(__('{0} is too large for the server', file.name), 'FileTooLarge', 413))
      reject(new ApiError(serverMessage(data) || __('{0} could not be uploaded', file.name), data?.exc_type || 'Error', xhr.status))
    }
    xhr.onerror = () => {
      signal?.removeEventListener('abort', onAbort)
      offline.value = true
      reject(new ApiError(__('No connection to the server'), 'NetworkError', 0))
    }
    xhr.onabort = () => reject(new ApiError(__('Upload cancelled'), 'AbortError'))
    xhr.send(form)
  })
}
