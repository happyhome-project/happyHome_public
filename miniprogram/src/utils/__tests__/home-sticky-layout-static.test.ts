import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const page = readFileSync(resolve(__dirname, '../../pages/index/index.vue'), 'utf8')
const archiveTopicTabs = readFileSync(resolve(__dirname, '../../components/ArchiveTopicTabs.vue'), 'utf8')
const template = page.slice(0, page.indexOf('<script'))
const repositoryRoot = resolve(__dirname, '../../../..')
const rootPackage = JSON.parse(readFileSync(resolve(repositoryRoot, 'package.json'), 'utf8'))
const miniprogramPackage = JSON.parse(readFileSync(resolve(repositoryRoot, 'miniprogram/package.json'), 'utf8'))
const h5Smoke = readFileSync(resolve(repositoryRoot, 'scripts/test-h5-home-sticky-smoke.mjs'), 'utf8')

function ruleBody(selector: string) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = page.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 's'))
  expect(match, `missing style rule for ${selector}`).toBeTruthy()
  return match?.[1] || ''
}

describe('home progressive sticky navigation', () => {
  test('stacks search below masthead and tags below search', () => {
    expect(page).toContain('class="home-search-sticky-shell"')
    expect(page).toMatch(/\.home-search-sticky-shell\s*\{[^}]*position:\s*sticky;/s)
    expect(page).toMatch(/\.home-search-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\)\);/s)
    expect(page).toMatch(/\.section-tabs-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\) \+ var\(--home-search-height\) - 1px\);/s)
    expect(page).toMatch(/<\/view>\r?\n\r?\n    <view class="home-search-sticky-shell"/)
    const search = page.indexOf('class="home-search-sticky-shell"')
    const live = page.indexOf('<!-- Live strip')
    expect(search).toBeLessThan(live)
    expect(page.indexOf('<PullRefreshHint')).toBeGreaterThan(search)
  })

  test('attaches the second sticky stage to the single visible archive topic tabs', () => {
    expect(template).toMatch(
      /<view class="archive-topic-shell">\s*<view class="section-tabs-sticky-shell section-tabs-sticky-shell--archive">\s*<ArchiveTopicTabs/,
    )
    expect(template).not.toMatch(/v-show="false"[^>]*class="section-tabs-sticky-shell"/)
    expect(template.match(/class="section-tabs-sticky-shell(?: [^"]*)?"/g) || []).toHaveLength(1)
  })

  test('builds the current H5 source before running the sticky smoke', () => {
    expect(rootPackage.scripts['test:h5:home-sticky']).toBeUndefined()
    expect(miniprogramPackage.scripts['test:unit']).toContain('node scripts/test-h5-home-sticky-smoke.mjs')
    expect(h5Smoke).toMatch(/import \{ spawnSync \} from 'node:child_process'/)
    expect(h5Smoke).toContain("['--workspace', 'miniprogram', 'run', 'build:h5']")
    expect(h5Smoke).toMatch(/const build = spawnSync\(buildCommand, buildArgs,/)
    expect(h5Smoke).toContain('/#/pages/index/index')
    expect(h5Smoke.indexOf('const build = spawnSync(buildCommand, buildArgs,')).toBeLessThan(
      h5Smoke.indexOf("const root = join(process.cwd(), 'miniprogram', 'dist', 'build', 'h5')"),
    )
  })

  test('runs sticky runtime and release policy checks in the existing miniprogram CI lane', () => {
    const command = miniprogramPackage.scripts['test:unit']
    expect(command).toContain('node --test scripts/lib/mp-replay-policy.test.mjs')
    expect(command).toContain('scripts/lib/release-ui-fixture-membership.test.mjs')
    expect(command).toContain('node scripts/test-home-tabs-scroll-static.mjs')
    expect(command).toContain('node scripts/test-h5-home-sticky-smoke.mjs')
  })

  test('keeps the search and tabs flat and opaque on the page background', () => {
    for (const selector of ['.home-search-sticky-shell', '.section-tabs-sticky-shell']) {
      const body = ruleBody(selector)
      expect(body).toContain('background: var(--hh-color-page);')
      expect(body).not.toMatch(/gradient|box-shadow|backdrop-filter/)
    }
    expect(ruleBody('.section-tabs-sticky-shell--archive')).not.toContain('gradient')
  })

  test('keeps refresh errors on the page surface with the loading text size', () => {
    const status = ruleBody('.home-refresh-status')
    const hint = readFileSync(resolve(__dirname, '../../components/PullRefreshHint.vue'), 'utf8')
    expect(status).not.toMatch(/background|border-radius/)
    expect(status).toContain('font-size: $hh-font-body-lg;')
    expect(hint).toContain('font-size: $hh-font-body-lg;')
  })

  test('keeps a 16px visual gap from the search box to tabs without changing sticky offsets', () => {
    const archiveTabsShell = ruleBody('.section-tabs-sticky-shell--archive')

    expect(archiveTabsShell).toMatch(/padding:\s*1px\s+0\s+0;/)
    expect(page).toMatch(/\.home-search-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\)\);/s)
    expect(page).toMatch(/\.section-tabs-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\) \+ var\(--home-search-height\) - 1px\);/s)
  })

  test('uses the Figma tab text and selected green fade without changing text geometry', () => {
    expect(archiveTopicTabs).toMatch(/\.archive-topic-tab\s*\{[^}]*color:\s*#292116;/s)
    expect(archiveTopicTabs).toMatch(/\.archive-topic-tab--active\s*\{[^}]*color:\s*#292116;[^}]*font-weight:\s*650;/s)
    expect(archiveTopicTabs).toMatch(
      /\.archive-topic-tab--active::after\s*\{[^}]*width:\s*102rpx;[^}]*height:\s*28rpx;[^}]*background:\s*linear-gradient\(90deg,\s*rgba\(61, 173, 125, 0\.3\) 0%,\s*rgba\(61, 173, 125, 0\) 100%\);/s,
    )
    expect(archiveTopicTabs).not.toContain('#ff2442')
  })

  test('ends the hero above the search box and reserves the bottom gap in the sticky height', () => {
    expect(ruleBody('.home-shell')).not.toContain('margin-bottom')
    expect(ruleBody('.home-search-sticky-shell')).toContain('padding: 4rpx var(--hh-page-x) 16px;')
    expect(ruleBody('.home-search-sticky-shell .home-search-box')).toContain('min-height: 90rpx;')
    expect(page).toContain('--home-search-height: calc(94rpx + 16px);')
  })

  test('uses one continuous color field from masthead through the quote and search surface', () => {
    const hero = ruleBody('.home-shell')
    const topbar = ruleBody('.home-topbar')

    expect(page).toMatch(/--home-hero-title-top:\s*#cff5f2;/)
    expect(page).toMatch(/--home-hero-title-edge:\s*#ddf4f4;/)
    expect(page).toMatch(/--home-hero-quote:\s*#def4f4;/)
    expect(page).toMatch(
      /--home-hero-highlight:\s*radial-gradient\(ellipse 270rpx 244rpx at 79% 59rpx,\s*rgba\(84, 211, 160, 0\.212\) 0%,\s*rgba\(84, 211, 160, 0\.212\) 20%,\s*rgba\(84, 211, 160, 0\.16\) 40%,\s*rgba\(84, 211, 160, 0\.056\) 68%,\s*rgba\(84, 211, 160, 0\) 100%\);/,
    )
    expect(page.match(/var\(--home-hero-highlight\)/g) || []).toHaveLength(2)
    expect(hero).toMatch(
      /linear-gradient\(180deg,\s*var\(--home-hero-title-top\) 0,\s*var\(--home-hero-title-edge\) calc\(150rpx \+ env\(safe-area-inset-top\)\),\s*var\(--home-hero-quote\) 60%,\s*var\(--hh-color-page\) 100%\)/,
    )
    expect(topbar).toMatch(
      /linear-gradient\(180deg,\s*var\(--home-hero-title-top\) 0,\s*var\(--home-hero-title-edge\) 100%\)/,
    )
  })

  test('reduces only the tabs top inset while preserving text geometry', () => {
    expect(archiveTopicTabs).toMatch(/padding:\s*0\s+var\(--hh-page-x\)\s+18rpx;/)
    expect(archiveTopicTabs).toMatch(/font-size:\s*28rpx;/)
    expect(archiveTopicTabs).toMatch(/line-height:\s*40rpx;/)
  })

  test('bridges the search surface into a denser activity heading without changing sticky offsets', () => {
    const activity = ruleBody('.group-section')
    const title = ruleBody('.group-section-title')

    expect(activity).toMatch(/margin:\s*0\s+0\s+34rpx;/)
    expect(activity).toContain('padding: 0 24rpx;')
    expect(activity).not.toContain('gradient')
    expect(title).toMatch(/margin-bottom:\s*12rpx;/)
    expect(title).toMatch(/font-size:\s*var\(--hh-text-heading-sm-size\);/)
    expect(title).toMatch(/line-height:\s*var\(--hh-text-heading-sm-line\);/)

    expect(page).toMatch(/\.home-search-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\)\);/s)
    expect(page).toMatch(/\.section-tabs-sticky-shell\s*\{[^}]*top:\s*calc\(150rpx \+ env\(safe-area-inset-top\) \+ var\(--home-search-height\) - 1px\);/s)
  })
})
