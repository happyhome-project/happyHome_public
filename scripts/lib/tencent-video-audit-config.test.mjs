import assert from 'node:assert/strict'
import { test } from 'node:test'
import { configureTencentVideoAudit } from './tencent-video-audit-config.mjs'

test('configures the existing runtime role and installs a fenced timer before turning on paid submissions', async () => {
  const timerName = 'post-ci-video-audit-every-minute'
  const unrelated = { TriggerName: 'another-post-job' }
  const triggers = [unrelated]
  const operations = []
  let variables = [{ Key: 'WX_APPSECRET', Value: 'existing-secret' }]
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
  assert.deepEqual(await configureTencentVideoAudit(options), { changed: true, timer: timerName })
  assert.deepEqual(operations, ['fence:CreateTrigger', 'CreateTrigger', 'fence:UpdateFunctionConfiguration', 'UpdateFunctionConfiguration'])
  assert.equal(triggers[0], unrelated)
  assert.equal(triggers[1].TriggerName, timerName)
  const saved = Object.fromEntries(variables.map(({ Key, Value }) => [Key, Value]))
  assert.equal(saved.WX_APPSECRET, 'existing-secret')
  assert.equal(saved.TENCENT_CI_VIDEO_ENABLED, '1')
  assert.equal(saved.TENCENT_CI_VIDEO_TIMER_TOKEN, triggers[1].CustomArgument)
  assert.ok(!saved.TENCENT_SECRET_KEY)
  operations.length = 0
  assert.deepEqual(await configureTencentVideoAudit(options), { changed: false, timer: timerName })
  assert.deepEqual(operations, [])
})
