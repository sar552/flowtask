import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const E2E_DIR = path.dirname(fileURLToPath(import.meta.url))
/** Written by the global setup: the run's users with their random passwords. Git ignores it. */
export const STATE_FILE = path.join(E2E_DIR, '.state', 'users.json')
const BENCH = process.env.FRAPPE_BENCH_PATH || path.resolve(E2E_DIR, '../../../..')

export type UserKey = 'emp_a' | 'emp_b' | 'dev_a' | 'dev_b' | 'wrk' | 'mgr'
export type TestUser = { email: string; password: string; role: string; full_name: string }

export function site(): string {
  const name = process.env.FLOWTASK_E2E_SITE
  if (!name) throw new Error('Set FLOWTASK_E2E_SITE to the development site to test, e.g. FLOWTASK_E2E_SITE=mysite.local yarn e2e')
  return name
}

/** Runs flowtask.tests.e2e_fixture.<step> on the site through the bench CLI. */
export function fixture(step: 'setup' | 'teardown') {
  execFileSync(process.env.FRAPPE_BENCH_CMD || 'bench', ['--site', site(), 'execute', `flowtask.tests.e2e_fixture.${step}`, '--kwargs', JSON.stringify({ path: STATE_FILE })], {
    cwd: BENCH,
    stdio: ['ignore', 'inherit', 'inherit'],
  })
}

export function users(): Record<UserKey, TestUser> {
  return JSON.parse(readFileSync(STATE_FILE, 'utf8')).users
}
