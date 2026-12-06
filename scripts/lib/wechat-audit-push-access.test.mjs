import assert from 'node:assert/strict'
import { test } from 'node:test'
import { assertWechatAuditPushProtected, protectWechatAuditPush } from './wechat-audit-push-access.mjs'

const ENV_ID = 'audit-fixture-env'
const FUNCTION_NAME = 'wechat-media-audit-event'
const REQUEST_ID = 'response-received'
const PROTECTED = { legacyClientDenied: true, httpApiOrdinaryRolesDenied: true, httpGatewayUnbound: true, scfHttpTriggerAbsent: true }

function route(name, index = 0) {
  return { Name: name, APIId: `route-${index}`, ServiceId: ENV_ID, EnvId: ENV_ID, Path: '/alias' }
}

function scfTrigger(type, index = 0, qualifier = '$LATEST') {
  return { Type: type, TriggerName: `trigger-${index}`, Qualifier: qualifier }
}

function harness(overrides = {}) {
  const calls = []
  const originalRules = { '*': { invoke: 'auth != null' }, otherFn: { invoke: true }, [FUNCTION_NAME]: { invoke: true } }
  let rules = structuredClone(overrides.rules || originalRules)
  const options = {
    envId: ENV_ID,
    async beforeUpdate(action) {
      calls.push(`fence:${action}`)
      if (overrides.afterFence) rules = overrides.afterFence(rules)
    },
    managerFactory(envId) {
      assert.equal(envId, ENV_ID)
      return {
        commonService(service, version) {
          return {
            async call({ Action, Param }) {
              calls.push(Action)
              if (Action === 'DescribeEnvInfo') {
                assert.equal(service, 'tcb')
                assert.deepEqual(Param, { EnvId: ENV_ID })
                return { RequestId: REQUEST_ID, EnvInfo: { EnvBaseInfo: {
                  EnvId: ENV_ID, Meta: [], PostgreSQL: [], Functions: [{ Namespace: 'audit-namespace' }], ...overrides.env,
                } } }
              }
              if (Action === 'GetFunction') {
                assert.equal(service, 'scf')
                assert.deepEqual(Param, { Namespace: 'audit-namespace', FunctionName: FUNCTION_NAME, ShowCode: 'FALSE' })
                return { RequestId: REQUEST_ID, FunctionName: FUNCTION_NAME, Namespace: 'audit-namespace', Type: 'Event', Status: 'Active', ...overrides.detail }
              }
              if (Action === 'ListTriggers') {
                assert.equal(service, 'scf')
                assert.deepEqual(Param, { Namespace: 'audit-namespace', FunctionName: FUNCTION_NAME, Offset: Param.Offset, Limit: 20 })
                const triggers = overrides.scfTriggers || []
                return { RequestId: REQUEST_ID, TotalCount: triggers.length, Triggers: triggers.slice(Param.Offset, Param.Offset + Param.Limit), ...overrides.scfTriggerResponse }
              }
              if (Action === 'DescribeResourcePolicyList') {
                assert.equal(service, 'lowcode')
                assert.equal(version, '2021-01-08')
                assert.deepEqual(Param, { EnvId: ENV_ID, ResourceType: 'policy' })
                return { RequestId: REQUEST_ID, Data: { Total: '0', PolicyList: [] }, ...overrides.policies }
              }
              assert.equal(service, 'tcb')
              if (Action === 'DescribeCloudBaseGWAPI') {
                const routes = overrides.routes || [route('another-function')]
                assert.equal(Param.ServiceId, ENV_ID)
                assert.equal(Param.EnableUnion, true)
                return { RequestId: REQUEST_ID, Offset: Param.Offset, Total: routes.length, APISet: routes.slice(Param.Offset, Param.Offset + Param.Limit), ...overrides.routeResponse }
              }
              if (Action === 'DescribeSecurityRule') {
                assert.deepEqual(Param, { EnvId: ENV_ID, ResourceType: 'FUNCTION' })
                return { RequestId: REQUEST_ID, AclTag: 'CUSTOM', Rule: JSON.stringify(rules), ...overrides.ruleResponse }
              }
              if (Action === 'ModifySecurityRule') {
                assert.deepEqual(calls.slice(-3, -1), ['fence:ModifySecurityRule', 'DescribeSecurityRule'])
                assert.equal(Param.EnvId, ENV_ID)
                assert.equal(Param.ResourceType, 'FUNCTION')
                assert.equal(Param.AclTag, 'CUSTOM')
                const updated = JSON.parse(Param.Rule)
                rules = overrides.afterWrite ? overrides.afterWrite(updated) : updated
                return { RequestId: REQUEST_ID }
              }
              assert.fail(`Unexpected action: ${Action}`)
            },
          }
        },
      }
    },
  }
  return { calls, options, originalRules, currentRules: () => rules }
}

test('preserves the full existing rules and fences the one function rule mutation', async () => {
  const { calls, options, originalRules, currentRules } = harness()
  await assert.rejects(assertWechatAuditPushProtected(options), /protected WeChat audit FUNCTION rule/)
  assert.deepEqual(await protectWechatAuditPush(options), { changed: true, ...PROTECTED })
  assert.deepEqual(currentRules(), { ...originalRules, [FUNCTION_NAME]: { invoke: false } })
  assert.deepEqual(await protectWechatAuditPush(options), { changed: false, ...PROTECTED })
  assert.deepEqual(await assertWechatAuditPushProtected(options), PROTECTED)
  assert.equal(calls.filter(action => action === 'ModifySecurityRule').length, 1)
})

test('adds an exact deny when the protected function previously inherited the wildcard', async () => {
  const rules = { '*': { invoke: 'auth != null' }, otherFn: { invoke: false } }
  const { options, currentRules } = harness({ rules })
  assert.deepEqual(await protectWechatAuditPush(options), { changed: true, ...PROTECTED })
  assert.deepEqual(currentRules(), { ...rules, [FUNCTION_NAME]: { invoke: false } })
})

test('rejects changing authorization engines, custom grants, and incomplete evidence before mutation', async () => {
  for (const [overrides, expected] of [
    [{ env: { Meta: [{ Key: 'authz_engine', Value: 'opa' }] } }, /legacy CloudBase authorization engine/],
    [{ env: { PostgreSQL: [{}] } }, /legacy CloudBase authorization engine/],
    [{ policies: { RequestId: '', SkippedReason: 'opa_authz_engine' } }, /default HTTP API deny/],
    [{ policies: { Data: { Total: '1', PolicyList: [] } } }, /default HTTP API deny/],
    [{ policies: { Data: { Total: '1', PolicyList: [{ Effect: 'allow' }] } } }, /default HTTP API deny/],
    [{ detail: { Type: 'HTTP' } }, /active WeChat audit Event function/],
    [{ routeResponse: { Total: 2, APISet: [] } }, /complete CloudBase HTTP Gateway route list/],
    [{ ruleResponse: { Rule: null } }, /existing custom CloudBase function security rules/],
  ]) {
    const { calls, options } = harness(overrides)
    await assert.rejects(protectWechatAuditPush(options), expected)
    assert.ok(!calls.includes('ModifySecurityRule'))
  }
})

test('rejects an alternate Gateway path to the function on a later page', async () => {
  const routes = Array.from({ length: 50 }, (_, index) => route(`other-${index}`, index))
  routes.push(route(FUNCTION_NAME, 50))
  const { calls, options } = harness({ routes })
  await assert.rejects(protectWechatAuditPush(options), /must have no CloudBase HTTP Gateway route/)
  assert.equal(calls.filter(action => action === 'DescribeCloudBaseGWAPI').length, 2)
  assert.ok(!calls.includes('ModifySecurityRule'))
})

test('does not certify protection when the rule readback loses an unrelated entry', async () => {
  const { options } = harness({ afterWrite: updated => ({ '*': updated['*'], [FUNCTION_NAME]: updated[FUNCTION_NAME] }) })
  await assert.rejects(protectWechatAuditPush(options), /protected WeChat audit FUNCTION rule/)
})

test('avoids overwriting another rule change during release fencing', async () => {
  const { calls, options } = harness({ afterFence: rules => ({ ...rules, otherFn: { invoke: false } }) })
  await assert.rejects(protectWechatAuditPush(options), /rules changed during release fencing/)
  assert.ok(!calls.includes('ModifySecurityRule'))
})

test('permits complete non-HTTP SCF triggers and rejects HTTP triggers on later qualifiers', async () => {
  const scfTriggers = Array.from({ length: 20 }, (_, index) => scfTrigger('timer', index))
  const valid = harness({ scfTriggers })
  assert.deepEqual(await protectWechatAuditPush(valid.options), { changed: true, ...PROTECTED })

  for (const type of ['http', 'apigw', 'clb']) {
    const invalid = harness({ scfTriggers: [...scfTriggers, scfTrigger(type, 20, 'another-alias')] })
    await assert.rejects(protectWechatAuditPush(invalid.options), /must have no SCF HTTP trigger/)
    assert.equal(invalid.calls.filter(action => action === 'ListTriggers').length, 2)
    assert.ok(!invalid.calls.includes('ModifySecurityRule'))
  }
})

test('rejects an incomplete or malformed SCF trigger response before mutation', async () => {
  for (const scfTriggerResponse of [
    { TotalCount: 1, Triggers: [] },
    { TotalCount: 0, Triggers: null },
    { TotalCount: 1, Triggers: [{ Type: '' }] },
    { TotalCount: 0, Triggers: [], RequestId: '' },
  ]) {
    const { calls, options } = harness({ scfTriggerResponse })
    await assert.rejects(protectWechatAuditPush(options), /SCF trigger/)
    assert.ok(!calls.includes('ModifySecurityRule'))
  }
})
