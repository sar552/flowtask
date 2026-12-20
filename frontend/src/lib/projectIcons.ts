import { Briefcase, Building2, ChartColumn, Code, Database, Factory, Folder, Globe, LifeBuoy, Package, Server, ShoppingCart, Smartphone, Truck, Users, Wrench } from '@lucide/vue'
import type { Component } from 'vue'

/** Icons a project can use (FlowTask Project.icon, default "folder"), shown in the project's colour. */
export const PROJECT_ICONS: Record<string, Component> = {
  folder: Folder,
  globe: Globe,
  server: Server,
  database: Database,
  code: Code,
  smartphone: Smartphone,
  truck: Truck,
  package: Package,
  'shopping-cart': ShoppingCart,
  factory: Factory,
  building: Building2,
  briefcase: Briefcase,
  chart: ChartColumn,
  users: Users,
  'life-buoy': LifeBuoy,
  wrench: Wrench,
}

/** English names of the icons (translated where shown), for screen readers and tooltips. */
export const PROJECT_ICON_LABELS: Record<string, string> = {
  folder: 'Folder',
  globe: 'Globe',
  server: 'Server',
  database: 'Database',
  code: 'Code',
  smartphone: 'Phone',
  truck: 'Truck',
  package: 'Box',
  'shopping-cart': 'Shopping cart',
  factory: 'Factory',
  building: 'Building',
  briefcase: 'Briefcase',
  chart: 'Chart',
  users: 'People',
  'life-buoy': 'Life buoy',
  wrench: 'Wrench',
}

export function projectIcon(name?: string | null): Component {
  return (name && PROJECT_ICONS[name]) || Folder
}
