import { ref } from 'vue'

interface TouchPoint { clientX: number; clientY: number }
interface PullEvent { touches: ArrayLike<TouchPoint> }

const threshold = 44

// Only move the content after a single finger starts a vertical pull at the top.
export function usePullRefresh(canStart: () => boolean, reload: () => Promise<void>) {
  const pullHeight = ref(0)
  const refreshing = ref(false)
  let origin: TouchPoint | undefined

  function cancelPull() {
    origin = undefined
    pullHeight.value = 0
  }

  function startPull({ touches }: PullEvent) {
    cancelPull()
    if (touches.length === 1 && !refreshing.value && canStart()) {
      origin = touches[0]
    }
  }

  function movePull({ touches }: PullEvent) {
    if (!origin) return
    if (touches.length !== 1 || !canStart()) return cancelPull()
    const dx = Math.abs(touches[0].clientX - origin.clientX)
    const dy = touches[0].clientY - origin.clientY
    if (Math.max(dx, Math.abs(dy)) < 6) {
      pullHeight.value = 0
      return
    }
    if (dy <= dx) return cancelPull()
    pullHeight.value = Math.min(64, Math.round(dy / 2))
  }

  async function endPull() {
    const trigger = origin && pullHeight.value >= threshold && canStart()
    cancelPull()
    if (!trigger || refreshing.value) return
    refreshing.value = true
    const start = Date.now()
    try {
      await reload()
    } finally {
      const remaining = 480 - (Date.now() - start)
      if (remaining > 0) await new Promise(resolve => setTimeout(resolve, remaining))
      refreshing.value = false
    }
  }

  return { pullHeight, refreshing, startPull, movePull, endPull, cancelPull }
}
