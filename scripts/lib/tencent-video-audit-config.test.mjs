import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configureTencentMediaAudit } from './tencent-video-audit-config.mjs'

const timerName = 'post-ci-video-audit-every-minute'

function createHarness(initialEnv = {}) {
  const unrelated = { TriggerName: 'another-post-job' }
  const triggers = [unrelated]
  const operations = []
  let variables = Object.entries({ WX_APPSECRET: 'existing-secret', ...initialEnv }).map(([Key, Value]) => ({ Key, Value }))
  const managerFactory = () => ({
    env: { async getEnvInfo() {
      return { EnvInfo: {
        EnvId: 'env-1',
        Functions: [{ Namespace: 'env-1' }],
        Storages: [{ Bucket: 'fixture-bucket-12345', Region: 'ap-shanghai' }],
      } }
    } },
    commonService() {
      return { async call({ Action, Param }) {
        assert.equal(Param.FunctionName, 'post')
        assert.equal(Param.Namespace, 'env-1')
        if (Action === 'ListTriggers') return { Triggers: triggers }
        if (Action === 'GetFunction') {
          return {
            FunctionName: 'post', Namespace: 'env-1', Status: 'Active',
            Role: 'TCB_QcsRole', Environment: { Variables: variables },
          }
        }
        operations.push(Action)
        if (Action === 'CreateTrigger') triggers.push(Param)
        else if (Action === 'UpdateFunctionConfiguration') variables = Param.Environment.Variables
        else assert.fail('Unexpected mutation: ' + Action)
      } }
    },
  })
  const options = {
    envId: 'env-1', managerFactory, wait: async () => {},
    beforeUpdate: async (action) => { operations.push('fence:' + action) },
  }
  return { options, operations, triggers, unrelated, currentEnv: () => Object.fromEntries(variables.map(({ Key, Value }) => [Key, Value])) }
}

test('configures the existing runtime role and installs a fenced timer before turning on video submissions', async () => {
  const { options, operations, triggers, unrelated, currentEnv } = createHarness()
  const video = { ...options, enableVideo: true }
  assert.deepEqual(await configureTencentMediaAudit(video), { changed: true, timer: timerName })
  assert.deepEqual(operations, ['fence:CreateTrigger', 'CreateTrigger', 'fence:UpdateFunctionConfiguration', 'UpdateFunctionConfiguration'])
  assert.equal(triggers[0], unrelated)
  assert.equal(triggers[1].TriggerName, timerName)
  const saved = currentEnv()
  assert.equal(saved.WX_APPSECRET, 'existing-secret')
  assert.equal(saved.TENCENT_CI_VIDEO_ENABLED, '1')
  assert.equal(saved.TENCENT_CI_VIDEO_TIMER_TOKEN, triggers[1].CustomArgument)
  assert.ok(!Object.hasOwn(saved, 'TENCENT_CI_AUDIO_COVER_ENABLED'))
  assert.ok(!Object.hasOwn(saved, 'TENCENT_CI_ENV_ID'))
  assert.ok(!saved.TENCENT_SECRET_KEY)
  operations.length = 0
  assert.deepEqual(await configureTencentMediaAudit(video), { changed: false, timer: timerName })
  assert.deepEqual(operations, [])
})

test('audio-cover activation binds the release environment and preserves each existing video state', async () => {
  for (const videoFlag of [undefined, '0', '1']) {
    const initialEnv = videoFlag === undefined ? {} : { TENCENT_CI_VIDEO_ENABLED: videoFlag }
    const { options, operations, currentEnv, triggers } = createHarness(initialEnv)
    assert.deepEqual(await configureTencentMediaAudit({ ...options, enableAudioCover: true }), { changed: true, timer: timerName })
    const saved = currentEnv()
    assert.equal(saved.TENCENT_CI_VIDEO_ENABLED, videoFlag)
    assert.equal(Object.hasOwn(saved, 'TENCENT_CI_VIDEO_ENABLED'), videoFlag !== undefined)
    assert.equal(saved.TENCENT_CI_AUDIO_COVER_ENABLED, '1')
    assert.equal(saved.TENCENT_CI_ENV_ID, options.envId)
    assert.equal(saved.TENCENT_CI_BUCKET, 'fixture-bucket-12345')
    assert.equal(saved.TENCENT_CI_REGION, 'ap-shanghai')
    assert.equal(saved.TENCENT_CI_VIDEO_TIMER_TOKEN, triggers[1].CustomArgument)
    assert.ok(operations.indexOf('CreateTrigger') < operations.indexOf('UpdateFunctionConfiguration'))
  }
})

test('both explicit activations share a single timer and environment update', async () => {
  const { options, operations, currentEnv } = createHarness()
  await configureTencentMediaAudit({ ...options, enableVideo: true, enableAudioCover: true })
  assert.deepEqual(operations, ['fence:CreateTrigger', 'CreateTrigger', 'fence:UpdateFunctionConfiguration', 'UpdateFunctionConfiguration'])
  assert.equal(currentEnv().TENCENT_CI_VIDEO_ENABLED, '1')
  assert.equal(currentEnv().TENCENT_CI_AUDIO_COVER_ENABLED, '1')
})

test('audio-cover activation reuses a configured video timer and token', async () => {
  const { options, operations, currentEnv } = createHarness()
  await configureTencentMediaAudit({ ...options, enableVideo: true })
  const token = currentEnv().TENCENT_CI_VIDEO_TIMER_TOKEN
  operations.length = 0
  await configureTencentMediaAudit({ ...options, enableAudioCover: true })
  assert.deepEqual(operations, ['fence:UpdateFunctionConfiguration', 'UpdateFunctionConfiguration'])
  assert.equal(currentEnv().TENCENT_CI_VIDEO_TIMER_TOKEN, token)
  assert.equal(currentEnv().TENCENT_CI_VIDEO_ENABLED, '1')
  assert.equal(currentEnv().TENCENT_CI_AUDIO_COVER_ENABLED, '1')
})

test('does not configure Tencent CI without explicit activation', async () => {
  const { options, operations } = createHarness()
  await assert.rejects(configureTencentMediaAudit(options), /Select a Tencent CI media audit activation/)
  assert.deepEqual(operations, [])
})
