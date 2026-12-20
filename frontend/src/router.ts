import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { getBoot } from './lib/boot'

const staff = () => ['manager', 'developer'].includes(getBoot().user.level)
const list = () => import('./views/TaskListView.vue')

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', redirect: () => (staff() ? '/inbox' : '/requests') },
  { path: '/requests', name: 'requests', component: () => import('./views/RequestsHome.vue') },
  { path: '/inbox', name: 'inbox', component: list, meta: { view: 'inbox', staff: true } },
  { path: '/my', name: 'my', component: list, meta: { view: 'my', staff: true } },
  { path: '/today', name: 'today', component: () => import('./views/TodayView.vue'), meta: { staff: true } },
  { path: '/upcoming', name: 'upcoming', component: list, meta: { view: 'upcoming', staff: true } },
  { path: '/overdue', name: 'overdue', component: list, meta: { view: 'overdue', staff: true } },
  { path: '/tasks', name: 'all', component: list, meta: { view: 'all', staff: true } },
  { path: '/personal', name: 'personal', component: list, meta: { view: 'personal', staff: true } },
  { path: '/calendar', name: 'calendar', component: () => import('./views/CalendarView.vue'), meta: { staff: true } },
  { path: '/activity', name: 'activity', component: () => import('./views/ActivityView.vue') },
  { path: '/projects', name: 'projects', component: () => import('./views/ProjectsView.vue'), meta: { staff: true } },
  { path: '/projects/:name', name: 'project', component: () => import('./views/ProjectView.vue'), meta: { staff: true } },
  { path: '/time', name: 'time', component: () => import('./views/TimeView.vue'), meta: { staff: true } },
  { path: '/reports', name: 'reports', component: () => import('./views/ReportsView.vue'), meta: { staff: true } },
  { path: '/settings', name: 'settings', component: () => import('./views/SettingsView.vue') },
  { path: '/task/:name', name: 'task', component: () => import('./views/TaskPage.vue') },
  { path: '/:rest(.*)*', name: 'not-found', component: () => import('./views/NotFound.vue') },
]

export const router = createRouter({
  history: createWebHistory('/flowtask'),
  routes,
  scrollBehavior: (_to, _from, saved) => saved || undefined,
})

// Pages for developers redirect employees home; the server refuses their data either way.
router.beforeEach((to) => {
  if (to.meta.staff && !staff()) return '/requests'
})
