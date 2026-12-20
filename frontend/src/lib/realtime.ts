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
  // Production: socket.io sits behind the same origin (nginx). Only `bench start` serves it on
  // its own port, which is what Frappe's own client does too.
  let origin = window.location.origin
  if (boot.dev_server && boot.socketio_port) {
    origin = `${window.location.protocol}//${window.location.hostname}:${boot.socketio_port}`
  }
  const url = `${origin}/${boot.site_name}`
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
