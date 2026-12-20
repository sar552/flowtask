import { fixture } from './env'

export default async function globalTeardown() {
  // FLOWTASK_E2E_KEEP=1 leaves the users and their data in place to look at a failure
  if (process.env.FLOWTASK_E2E_KEEP) return
  fixture('teardown')
}
