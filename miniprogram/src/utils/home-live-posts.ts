import { shallowRef, watchEffect, type Ref } from 'vue'
import { homeExpiryTime } from '../../../cloud/shared/collaboration-expiry'

export function useHomeLivePosts<T extends { content?: Record<string, unknown>; eventStartsAt?: string }>(
  templates: Ref<{ _id: string; systemKey: string }[]>,
  posts: Ref<Record<string, T[]>>,
  visible: Ref<boolean>,
) {
  const result = shallowRef<Record<string, T[]>>({})
  const tick = shallowRef(0)
  watchEffect((cleanup) => {
    if (!visible.value) return
    const now = Date.now()
    let next = Infinity
    const filtered: Record<string, T[]> = {}
    for (const template of templates.value) {
      filtered[template._id] = (posts.value[template._id] || []).filter(post => {
        const expiry = homeExpiryTime(template.systemKey, post)
        if (expiry <= now) return false
        next = Math.min(next, expiry)
        return true
      })
    }
    result.value = filtered
    if (Number.isFinite(next)) {
      const current = tick.value
      const timer = setTimeout(() => { tick.value = current + 1 }, Math.min(next - now, 2147483647))
      cleanup(() => clearTimeout(timer))
    }
  })
  return result
}
