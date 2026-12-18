import { describe, expect, test, vi } from 'vitest'
import { usePullRefresh } from '../use-pull-refresh'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'

const currentDir = dirname(fileURLToPath(import.meta.url))
const srcRoot = resolve(currentDir, '../..')

function readProjectFile(relativePath: string) {
  return readFileSync(resolve(srcRoot, relativePath), 'utf-8')
}

describe('mini-program pull-down refresh contract', () => {
  test.each(['index', 'profile', 'create', 'my-posts', 'my-activities'])('%s locks the page and scrolls inside it', name => {
    const path = `pages/${name}/index`
    const pages = JSON.parse(readProjectFile('pages.json')).pages
    expect(pages.find((item: any) => item.path === path).style).toMatchObject({
      enablePullDownRefresh: false, disableScroll: true,
    })
    const code = readProjectFile(path + '.vue')
    expect(code).not.toContain('onPullDownRefresh')
    expect(code).toContain(':bounces="false"')
    if (name.startsWith('my-')) {
      expect(code).toContain('label="用例加载中"')
      expect(code).toContain('@scrolltolower="loadMore"')
    } else {
      expect(code.indexOf('<AppTabBar')).toBeGreaterThan(code.lastIndexOf('</scroll-view>'))
      if (name !== 'index') expect(code).not.toContain('usePullRefresh')
    }
  })

  test('onboarding keeps native refresh', () => {
    const pages = JSON.parse(readProjectFile('pages.json')).pages
    expect(pages.find((item: any) => item.path === 'pages/onboarding/index').style.enablePullDownRefresh).toBe(true)
    expect(readProjectFile('pages/onboarding/index.vue')).toContain('uni.stopPullDownRefresh()')
  })

  test('home refresh starts after search and keeps the previous feed', () => {
    const code = readProjectFile('pages/index/index.vue')
    expect(code.indexOf('class="home-feed"')).toBeGreaterThan(code.indexOf('class="home-search-sticky-shell"'))
    expect(code).toContain('label="用力加载中..."')
    expect(code).toContain('await refreshHomeData({ force: true, preserveArchive: true })')
    expect(code).toMatch(/if \(activeHomeRefreshPromise\)[\s\S]*await activeHomeRefreshPromise/)
  })

  test('home page does not load server guest intro config', () => {
    const code = readProjectFile('pages/index/index.vue')

    expect(code).not.toContain('normalizeGuestIntroConfig')
    expect(code).not.toContain('guestIntroConfig')
  })
})

describe('content pull gesture', () => {
  const touch = (clientX: number, clientY: number) => ({ touches: [{ clientX, clientY }] })

  test('rejects taps, short, reversed, horizontal, cancelled and mid-list pulls', async () => {
    const reload = vi.fn(async () => {})
    let top = true
    const pull = usePullRefresh(() => top, reload)
    for (const point of [touch(0, 0), touch(0, 30), touch(0, -100), touch(120, 100)]) {
      pull.startPull(touch(0, 0))
      pull.movePull(point)
      await pull.endPull()
    }
    pull.startPull(touch(0, 0))
    pull.movePull(touch(0, 110))
    pull.cancelPull()
    await pull.endPull()
    top = false
    pull.startPull(touch(0, 0))
    top = true
    pull.movePull(touch(0, 110))
    await pull.endPull()
    expect(reload).not.toHaveBeenCalled()
    expect(pull.pullHeight.value).toBe(0)
  })

  test('limits drag distance, refreshes only once and releases even on failure', async () => {
    vi.useFakeTimers()
    try {
      const reload = vi.fn(async () => { throw new Error('offline') })
      const pull = usePullRefresh(() => true, reload)
      const swipe = () => {
        pull.startPull(touch(0, 0))
        pull.movePull(touch(0, 400))
      }
      swipe()
      expect(pull.pullHeight.value).toBe(64)
      const done = expect(pull.endPull()).rejects.toThrow('offline')
      expect(pull.refreshing.value).toBe(true)
      swipe()
      await pull.endPull()
      expect(reload).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(480)
      await done
      expect(pull.refreshing.value).toBe(false)
      expect(pull.pullHeight.value).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
