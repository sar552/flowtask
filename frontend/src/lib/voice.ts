import { __ } from './i18n'

/** A recording stops by itself after this long: a voice message is a note, not a meeting. */
export const MAX_SECONDS = 10 * 60

// what browsers record: Chrome, Edge and Firefox make webm/opus, Safari (iPhone) makes mp4/aac
const FORMATS: [mime: string, ext: string][] = [
  ['audio/webm;codecs=opus', 'webm'],
  ['audio/webm', 'webm'],
  ['audio/mp4', 'm4a'],
  ['audio/ogg;codecs=opus', 'ogg'],
]

/** The first format this browser can record; an empty mime lets the browser choose. */
export function recordingFormat(): { mime: string; ext: string } {
  const R = (globalThis as any).MediaRecorder
  for (const [mime, ext] of FORMATS) if (R?.isTypeSupported?.(mime)) return { mime, ext }
  return { mime: '', ext: 'webm' }
}

/** The file extension for what the browser actually recorded. */
export function extensionFor(mime: string, fallback: string): string {
  if (/mp4|aac/.test(mime)) return 'm4a'
  if (/ogg/.test(mime)) return 'ogg'
  if (/webm/.test(mime)) return 'webm'
  return fallback
}

/** "Voice message 13-42-05.webm": readable in the file list, and no ":" (Windows refuses it in names). */
export function voiceFileName(ext: string, d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${__('Voice message')} ${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.${ext}`
}

/** What to tell the user when the microphone cannot be used. */
export function microphoneError(e: unknown): string {
  const name = (e as { name?: string })?.name
  if (name === 'NotAllowedError' || name === 'SecurityError')
    return __('Microphone access was denied. Allow it in the browser (the icon next to the address) and try again.')
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return __('No microphone found on this device.')
  if (name === 'NotReadableError') return __('The microphone is busy in another program.')
  return __('Could not start the recording: {0}', (e as Error)?.message || String(e))
}
