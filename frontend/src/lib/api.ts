import { ref } from 'vue'
import { getBoot } from './boot'
import { __ } from './i18n'

export const offline = ref(false)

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
  const div = document.createElement('div')
  div.innerHTML = html
  return (div.textContent || '').trim()
}

const POST_ONLY = /\.(create_task|update_task|task_action|bulk_update|move_task|reorder_day|set_tags|remove_attachment|add_comment|edit_comment|save_project|save_team|save_task_type|save_settings|start_timer|stop_timer|add_entry|delete_entry|save_preferences|mark_read|save_view|delete_view)$/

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
    if (res.status === 401 || (res.status === 403 && data?.exc_type === 'CSRFTokenError')) {
      window.location.href = '/login?redirect-to=' + encodeURIComponent(location.pathname)
    }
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

/** Uploads a private file attached to a document. */
export async function upload(
  file: File,
  target: { doctype: string; docname: string },
  onProgress?: (pct: number) => void,
): Promise<{ name: string; file_name: string; file_url: string; file_size: number }> {
  const boot = getBoot()
  const form = new FormData()
  form.append('file', file, file.name || 'screenshot.png')
  form.append('is_private', '1')
  form.append('doctype', target.doctype)
  form.append('docname', target.docname)
  form.append('folder', 'Home/Attachments')
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest()
    xhr.open('POST', '/api/method/upload_file')
    xhr.withCredentials = true
    xhr.setRequestHeader('Accept', 'application/json')
    xhr.setRequestHeader('X-Frappe-CSRF-Token', boot.csrf_token)
    xhr.upload.onprogress = (e) => e.lengthComputable && onProgress?.(Math.round((e.loaded / e.total) * 100))
    xhr.onload = () => {
      let data: any = null
      try {
        data = JSON.parse(xhr.responseText)
      } catch {
        /* ignore */
      }
      if (xhr.status >= 200 && xhr.status < 300 && data?.message) resolve(data.message)
      else reject(new ApiError(serverMessage(data) || __('The file could not be uploaded'), data?.exc_type, xhr.status))
    }
    xhr.onerror = () => reject(new ApiError(__('No connection to the server'), 'NetworkError', 0))
    xhr.send(form)
  })
}
