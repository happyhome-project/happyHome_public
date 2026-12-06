import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import './wechat-audit-push-access.test.mjs'
import { configureWechatAuditDirectPush, readWechatIdePushResponse, WECHAT_AUDIT_EVENT_FUNCTION } from './wechat-audit-direct-config.mjs'
import { configureWechatAuditCallback, readWechatAuditCallbackEnv, verifyWechatAuditCallback } from './wechat-audit-callback-config.mjs'

const APP_ID = 'wx0123456789abcdef'
const TOKEN = '1234567890abcdefghijklmnopqrstuv'
const ENV_ID = 'test-cloudbase'
const NAMESPACE = 'test-namespace'
const FUNCTION = 'wechat-audit-callback'
const SOURCE = { WX_APPID: APP_ID, WX_MESSAGE_TOKEN: TOKEN }

function directPushHarness({ enabled = false, callbacks = [] } = {}) {
  let config = { pushMode: 'cloudfunction', containerConfig: { qbase_open: false }, enable: enabled, callbacks }
  const steps = []
  const exact = { msgType: 'event', event: 'wxa_media_check', env: ENV_ID, functionName: WECHAT_AUDIT_EVENT_FUNCTION, enable: true }
  return {
    steps,
    exact,
    options: {
      envId: ENV_ID,
      appId: APP_ID,
      pushClient: {
        list: async () => config,
        subscribe: async () => {
          steps.push('subscribe')
          config = { ...config, enable: true, callbacks: [...config.callbacks, exact] }
        },
      },
      beforeUpdate: async (action) => { steps.push('fence:' + action) },
      protect: async () => { steps.push('protect'); return {} },
      verifyClientDenied: async () => { steps.push('probe') },
      assertProtected: async () => { steps.push('recheck') },
      openFunction: async ({ functionName }) => ({
        mergeEnvironment: async (env) => {
          assert.equal(functionName, WECHAT_AUDIT_EVENT_FUNCTION)
          assert.deepEqual(env, { WX_APPID: APP_ID, WX_MEDIA_AUDIT_DIRECT_ENABLED: '1' })
          steps.push('enable')
          return { changed: true }
        },
      }),
    },
  }
}

test('only configures direct push after actual client denial and preserves existing bindings', async () => {
  const { options, steps } = directPushHarness({
    enabled: true,
    callbacks: [{ msgType: 'text', event: '', env: ENV_ID, functionName: 'customer-messages', enable: true }],
  })
  const result = await configureWechatAuditDirectPush(options)
  assert.equal(result.subscriptionEnabled, true)
  assert.deepEqual(steps, ['protect', 'probe', 'recheck', 'fence:subscribe', 'subscribe', 'recheck', 'enable'])
})

test('does not take over another WeChat media audit destination', async () => {
  const { options, steps } = directPushHarness({
    enabled: true,
    callbacks: [{ msgType: 'event', event: 'wxa_media_check', env: 'other-env', functionName: 'audit', enable: true }],
  })
  await assert.rejects(configureWechatAuditDirectPush(options), /different destination/)
  assert.deepEqual(steps, [])
})

test('keeps the handler disabled when ordinary client denial is unavailable', async () => {
  const { options, steps } = directPushHarness()
  options.verifyClientDenied = async () => { throw new Error('permission probe failed') }
  await assert.rejects(configureWechatAuditDirectPush(options), /permission probe failed/)
  assert.deepEqual(steps, ['protect'])
})

test('does not turn on unrelated paused WeChat push subscriptions', async () => {
  const { options, steps } = directPushHarness({
    callbacks: [{ msgType: 'text', event: '', env: ENV_ID, functionName: 'customer-messages', enable: true }],
  })
  await assert.rejects(configureWechatAuditDirectPush(options), /also activate other event subscriptions/)
  assert.deepEqual(steps, [])
})

test('leaves a live, exact WeChat media audit subscription in place', async () => {
  const { exact } = directPushHarness()
  const { options, steps } = directPushHarness({ enabled: true, callbacks: [exact] })
  const result = await configureWechatAuditDirectPush(options)
  assert.equal(result.subscriptionEnabled, true)
  assert.deepEqual(steps, ['protect', 'probe', 'recheck', 'recheck', 'enable'])
})

test('keeps the official asynchronous subscription task for release recovery', () => {
  const pending = { status: 'pending', taskId: 'id-123', message: 'internal prompt text' }
  const tool = 'cloud_manage_msg_push'
  const responses = [
    'DevTools\n' + JSON.stringify(pending),
    JSON.stringify({ ok: true, result: pending }),
    'Waiting for confirmation (pending)\nTask ID: id-123',
  ]
  for (const response of responses) {
    assert.throws(() => readWechatIdePushResponse(response, tool), (error) => {
      assert.deepEqual(error.result, { pendingTask: { tool, taskId: 'id-123', status: 'pending' } })
      assert.doesNotMatch(error.message, /internal prompt text/)
      return true
    })
  }
})

function variables(values) {
  return Object.entries(values).map(([Key, Value]) => ({ Key, Value }))
}

function harness({ existing = variables({ OTHER_SETTING: 'keep', WX_MESSAGE_TOKEN: 'old' }), update, envId = ENV_ID } = {}) {
  const calls = []
  let current = existing
  let updating = false
  return {
    calls,
    options: {
      envId: ENV_ID,
      source: SOURCE,
      expectedAppId: APP_ID,
      beforeUpdate: async () => { calls.push('guarded') },
      wait: async () => { calls.push('wait') },
      managerFactory: (targetEnv) => {
        assert.equal(targetEnv, ENV_ID)
        return {
          env: {
            async getEnvInfo() {
              return { EnvInfo: { EnvId: envId, Functions: [{ Namespace: NAMESPACE }] } }
            },
          },
          commonService(service) {
            assert.equal(service, 'scf')
            return {
              async call({ Action, Param }) {
                calls.push({ Action, Param })
                if (Action === 'UpdateFunctionConfiguration') {
                  if (update) return update()
                  current = Param.Environment.Variables
                  updating = true
                  return
                }
                assert.equal(Action, 'GetFunction')
                const Status = updating ? 'Updating' : 'Active'
                updating = false
                return { FunctionName: FUNCTION, Namespace: NAMESPACE, Status, Environment: { Variables: current } }
              },
            }
          },
        }
      },
    },
  }
}

test('loads the release app credentials from the standard local file without using the CAM keys as audit settings', (t) => {
  const home = mkdtempSync(join(tmpdir(), 'wechat-audit-env-'))
  const settingsDir = join(home, '.happyhome')
  const settings = join(settingsDir, 'cam.env')
  mkdirSync(settingsDir)
  t.after(() => {
    unlinkSync(settings)
    rmdirSync(settingsDir)
    rmdirSync(home)
  })
  writeFileSync(settings, [
    'WX_APPID=' + APP_ID,
    'WX_MESSAGE_TOKEN="' + TOKEN + '"',
    'TENCENTCLOUD_SECRETKEY=fake-cam-secret',
  ].join('\n'))
  assert.deepEqual(readWechatAuditCallbackEnv({ expectedAppId: APP_ID, env: {}, home }), SOURCE)
  assert.throws(
    () => readWechatAuditCallbackEnv({ expectedAppId: APP_ID, env: { WX_APPID: 'wxwrong' }, home }),
    /must match/,
  )
})

test('rejects incomplete credentials and a missing release fence before CloudBase access', async () => {
  const managerFactory = () => assert.fail('CloudBase access should be unreachable')
  const { options } = harness()
  for (const [source, expectedAppId] of [
    [{}, APP_ID], [{ ...SOURCE, WX_MESSAGE_TOKEN: 'short' }, APP_ID], [SOURCE, 'wxwrong'], [SOURCE, undefined],
  ]) {
    await assert.rejects(configureWechatAuditCallback({ ...options, source, expectedAppId, managerFactory }), /WX_APPID/)
  }
  await assert.rejects(configureWechatAuditCallback({ ...options, beforeUpdate: undefined, managerFactory }), /mutation guard/)
})

test('fences the sole environment update, preserves other settings and waits for active readback', async () => {
  const { options, calls } = harness()
  const functionTarget = { Namespace: NAMESPACE, FunctionName: FUNCTION }
  const read = { Action: 'GetFunction', Param: { ...functionTarget, ShowCode: 'FALSE' } }
  const write = {
    Action: 'UpdateFunctionConfiguration',
    Param: { ...functionTarget, Environment: { Variables: variables({ OTHER_SETTING: 'keep', WX_MESSAGE_TOKEN: TOKEN, WX_APPID: APP_ID }) } },
  }
  assert.deepEqual(await configureWechatAuditCallback(options), { changed: true })
  assert.deepEqual(calls, [read, 'guarded', write, read, 'wait', read])
})

test('skips writes for the same configuration and fails closed for a guard error, namespace mismatch, or unsupported variable', async () => {
  const unchanged = harness({ existing: variables({ OTHER_SETTING: 'keep', ...SOURCE }) })
  assert.deepEqual(await configureWechatAuditCallback(unchanged.options), { changed: false })
  assert.equal(unchanged.calls.length, 1)

  const rejected = harness()
  await assert.rejects(configureWechatAuditCallback({
    ...rejected.options,
    beforeUpdate: async () => { throw new Error('release lock unavailable') },
  }), /release lock unavailable/)
  assert.equal(rejected.calls.length, 1)

  const mismatch = harness({ envId: 'another-environment' })
  await assert.rejects(configureWechatAuditCallback(mismatch.options), /confirm.*namespace/)
  assert.equal(mismatch.calls.length, 0)

  const unresolved = harness({ existing: [{ Key: 'SECRET_REFERENCE', ValueFrom: { SecretName: 'existing' } }] })
  await assert.rejects(configureWechatAuditCallback(unresolved.options), /Could not preserve/)
  assert.equal(unresolved.calls.length, 1)
})

test('redacts provider errors and requires exact readback of the merged settings', async () => {
  const providerFailure = harness({ update: () => { throw new Error('provider included request ' + TOKEN) } })
  await assert.rejects(configureWechatAuditCallback(providerFailure.options), (error) => {
    assert.match(error.message, /CloudBase request failed/)
    assert.equal(error.message.includes(TOKEN), false)
    assert.equal(error.cause, undefined)
    return true
  })

  const ignored = harness({ update: () => {} })
  await assert.rejects(configureWechatAuditCallback(ignored.options), /Timed out waiting for/)
  assert.equal(ignored.calls.filter((call) => call?.Action === 'UpdateFunctionConfiguration').length, 1)
})

test('verifies the exact production-style route rejects unsigned requests and echoes a valid challenge', async () => {
  const managerFactory = () => ({ access: {
    async getAccessList() {
      return { APISet: [{ Name: FUNCTION, Path: '/wechat-audit-callback' }] }
    },
    async getDomainList() {
      return { DefaultDomain: ENV_ID + '.service.tcloudbase.com' }
    },
  } })
  const request = async (url, { redirect }) => {
    assert.equal(redirect, 'error')
    assert.equal(url.origin, 'https://' + ENV_ID + '.service.tcloudbase.com')
    assert.equal(url.pathname, '/wechat-audit-callback')
    if (!url.search) return new Response('', { status: 403 })
    const { timestamp, nonce, echostr, signature } = Object.fromEntries(url.searchParams)
    assert.equal(signature, createHash('sha1').update([TOKEN, timestamp, nonce].sort().join('')).digest('hex'))
    assert.ok(!url.href.includes(TOKEN))
    return new Response(echostr)
  }
  const options = { envId: ENV_ID, expectedAppId: APP_ID, source: SOURCE, managerFactory, request }
  assert.deepEqual(await verifyWechatAuditCallback(options), { unsignedStatus: 403, signedStatus: 200 })
  await assert.rejects(verifyWechatAuditCallback({
    ...options, request: async () => new Response('Callback unavailable', { status: 503 }),
  }), /Unsigned WeChat/)
})
