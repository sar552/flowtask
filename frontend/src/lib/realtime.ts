import { ref } from 'vue'
import { io, type Socket } from 'socket.io-client'
import { getBoot } from './boot'

export const connected = ref(true)
type Listener = (msg: any) => void
const listeners: Record<string, Set<Listener>> = {}
let socket: Socket | null = null

/** Connects to Frappe's socket.io server. Pushes carry only ids; data is re-read through the API. */
export function connectRealtime() {
  if (socket) return
  const boot = getBoot()
  const host = window.location.hostname
  const devPort = window.location.port && boot.socketio_port ? `:${boot.socketio_port}` : ''
  const protocol = devPort ? 'http' : window.location.protocol.replace(':', '')
  const url = `${protocol}://${host}${devPort || (window.location.port ? ':' + window.location.port : '')}/${boot.site_name}`
  socket = io(url, { withCredentials: true, reconnectionAttempts: Infinity, reconnectionDelayMax: 10000, transports: ['websocket', 'polling'] })
  socket.on('connect', () => (connected.value = true))
  socket.on('disconnect', () => (connected.value = false))
  socket.on('connect_error', () => (connected.value = false))
  for (const event of ['flowtask', 'notification']) {
    socket.on(event, (msg: any) => listeners[event]?.forEach((fn) => fn(msg)))
  }
}

export function onRealtime(event: 'flowtask' | 'notification', fn: Listener): () => void {
  ;(listeners[event] ||= new Set()).add(fn)
  return () => listeners[event]?.delete(fn)
}
