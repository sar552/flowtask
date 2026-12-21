import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import { getBoot } from './lib/boot'

const level = () => getBoot().user.level
const staff = () => ['manager', 'developer'].includes(level())
/** Workers do tasks too: every task page but the Inbox and Reports. */
const works = () => staff() || level() === 'worker'
const home = () => (staff() ? '/inbox' : works() ? '/my' : '/requests')
const list = () => import('./views/TaskListView.vue')

const routes: RouteRecordRaw[] = [
  { path: '/', name: 'home', redirect: home },
  { path: '/requests', name: 'requests', component: () => import('./views/RequestsHome.vue') },
  { path: '/inbox', name: 'inbox', component: list, meta: { view: 'inbox', staff: true } },
  { path: '/my', name: 'my', component: list, meta: { view: 'my', work: true } },
  { path: '/today', name: 'today', component: () => import('./views/TodayView.vue'), meta: { work: true } },
  { path: '/upcoming', name: 'upcoming', component: list, meta: { view: 'upcoming', work: true } },
  { path: '/overdue', name: 'overdue', component: list, meta: { view: 'overdue', work: true } },
  { path: '/tasks', name: 'all', component: list, meta: { view: 'all', work: true } },
  { path: '/personal', name: 'personal', component: list, meta: { view: 'personal', work: true } },
  { path: '/calendar', name: 'calendar', component: () => import('./views/CalendarView.vue'), meta: { work: true } },
  { path: '/activity', name: 'activity', component: () => import('./views/ActivityView.vue') },
  { path: '/projects', name: 'projects', component: () => import('./views/ProjectsView.vue'), meta: { work: true } },
  { path: '/projects/:name', name: 'project', component: () => import('./views/ProjectView.vue'), meta: { work: true } },
  { path: '/time', name: 'time', component: () => import('./views/TimeView.vue'), meta: { work: true } },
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

// Pages for developers (and, for task pages, workers) send everyone else home; the server
// refuses their data either way.
router.beforeEach((to) => {
  if ((to.meta.staff && !staff()) || (to.meta.work && !works())) return home()
})
