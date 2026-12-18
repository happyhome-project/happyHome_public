import { effectScope, nextTick, ref } from 'vue'
import { expect, test, vi } from 'vitest'
import { useHomeLivePosts } from '../home-live-posts'

test('cached cards expire on screen and on resume without changing the source posts', async () => {
  vi.useFakeTimers()
  const scope = effectScope()
  try {
    vi.setSystemTime(new Date('2026-12-13T05:59:59Z'))
    const visible = ref(true)
    const templates = ref([{ _id: 'rides', systemKey: 'carpool' }])
    const posts = ref({ rides: ['13', '14', '15'].map(hour => ({
      content: { carpool_departure_time: '2026-12-13T' + hour + ':00:00' },
    })) })
    const cards = scope.run(() => useHomeLivePosts(templates, posts, visible))!
    expect(cards.value.rides).toHaveLength(2)
    await vi.advanceTimersByTimeAsync(1000)
    expect(cards.value.rides).toHaveLength(1)
    visible.value = false
    await nextTick()
    expect(vi.getTimerCount()).toBe(0)
    vi.advanceTimersByTime(3600000)
    visible.value = true
    await nextTick()
    expect(cards.value.rides).toHaveLength(0)
    expect(posts.value.rides).toHaveLength(3)
  } finally {
    scope.stop()
    vi.useRealTimers()
  }
})
