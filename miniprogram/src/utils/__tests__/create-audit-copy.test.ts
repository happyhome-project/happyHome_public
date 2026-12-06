import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, test } from 'vitest'

const source = readFileSync(resolve(process.cwd(), 'src/pages/create/index.vue'), 'utf8')

describe('create audit feedback', () => {
  test('pending media tells the author it will publish automatically after passing', () => {
    expect(source).toContain('图片或音频正在安全审核，通过后将自动发布。')
    expect(source).toContain('图片或音频正在安全审核，通过后将自动更新。')
  })

  test('publish and save failures show retry instructions without exception details', () => {
    const submit = source.slice(source.indexOf('async function handleSubmit()'), source.indexOf('</script>'))
    expect(submit).toContain("console.error('[create] submission failed', error)")
    expect(submit).toMatch(/uni\.showModal\(\{\s*title: isEditMode\.value \? '保存失败' : '发布失败',\s*content: '请稍后重试。',\s*showCancel: false,?\s*\}\)/)
    expect(submit).not.toMatch(/content:\s*error/)
  })
})
