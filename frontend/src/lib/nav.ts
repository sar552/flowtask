import { useRoute, useRouter } from 'vue-router'

/** Opens a task in the side drawer, keeping the current list (and its scroll) underneath. */
export function useOpenTask() {
  const router = useRouter()
  const route = useRoute()
  return (name: string) => {
    if (route.name === 'task') router.push({ name: 'task', params: { name } })
    else router.push({ query: { ...route.query, task: name } })
  }
}
