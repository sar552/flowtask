import { Bug, Circle, ClipboardList, FlaskConical, Flag, LifeBuoy, Sparkles, User, WandSparkles, Zap } from '@lucide/vue'
import type { Component } from 'vue'

/** Icons a task type can use (FlowTask Task Type.icon). "clipboard" is the General Task default:
 * a plain circle next to the status circle read like a second checkbox (audit A-19). */
export const TYPE_ICONS: Record<string, Component> = {
  clipboard: ClipboardList,
  bug: Bug,
  sparkles: Sparkles,
  wand: WandSparkles,
  'life-buoy': LifeBuoy,
  flask: FlaskConical,
  user: User,
  flag: Flag,
  zap: Zap,
  circle: Circle,
}

/** English names of the icons (translated where shown), for screen readers and tooltips. */
export const TYPE_ICON_LABELS: Record<string, string> = {
  clipboard: 'Clipboard',
  bug: 'Bug',
  sparkles: 'Sparkles',
  wand: 'Magic wand',
  'life-buoy': 'Life buoy',
  flask: 'Flask',
  user: 'Person',
  flag: 'Flag',
  zap: 'Lightning',
  circle: 'Circle',
}

export const DEFAULT_TYPE_ICON = ClipboardList

export function typeIcon(name?: string | null): Component {
  return (name && TYPE_ICONS[name]) || DEFAULT_TYPE_ICON
}
