import { execFile } from 'node:child_process'
import { mkdtempSync, rmdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { isDeepStrictEqual, promisify } from 'node:util'
import { openReleaseScfFunction } from './release-scf-function-config.mjs'
import { assertWechatAuditPushProtected, protectWechatAuditPush } from './wechat-audit-push-access.mjs'

export const WECHAT_AUDIT_EVENT_FUNCTION = 'wechat-media-audit-event'
const EVENT = 'wxa_media_check'
const run = promisify(execFile)

function quotePowerShell(arg) {
  return "'" + String(arg).replaceAll("'", "''") + "'"
}

export function readWechatIdePushResponse(output, tool) {
  let data = null
  try {
    const start = output.search(/^\s*\{/m)
    if (start >= 0) data = JSON.parse(output.slice(start))
  } catch {}
  const pendingText = !data && /\bpending\b|待确认|等待.*(?:确认|授权)/i.test(output)
  const pending = pendingText
    ? { taskId: output.match(/(?:taskId|task[ _-]+id|任务\s*ID)\s*[:：=]\s*["']?([a-zA-Z0-9_.:-]+)/i)?.[1] }
    : [data, data?.result].find((value) => value?.status === 'pending')
  if (pending) {
    const taskId = String(pending.taskId || '')
    if (!/^[a-zA-Z0-9_.:-]{1,160}$/.test(taskId)) {
      throw new Error('WeChat DevTools returned an unrecognized pending message push task')
    }
    const error = new Error('Confirm the WeChat message push operation in DevTools, then verify this existing task before retrying')
    error.result = { pendingTask: { tool, taskId, status: 'pending' } }
    throw error
  }
  if (!data) throw new Error('WeChat DevTools did not return a message push response')
  if (data?.ok !== true || data.result?.success !== true) {
    throw new Error('WeChat DevTools did not authorize or complete the message push command')
  }
  return data.result
}

async function callWechatIde(cli, args) {
  const ideArgs = ['-c', 'codex', ...args]
  let output
  try {
    const options = { timeout: 90000, encoding: 'utf8', windowsHide: true }
    const result = process.platform === 'win32'
      ? await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
          `& ${[cli, ...ideArgs].map(quotePowerShell).join(' ')}`], options)
      : await run(cli, ideArgs, options)
    output = result.stdout
  } catch (error) {
    const response = error.stdout || error.stderr
    if (!response) throw new Error('WeChat DevTools message push command failed')
    readWechatIdePushResponse(response, args[0])
    throw new Error('WeChat DevTools message push command failed')
  }
  return readWechatIdePushResponse(output, args[0])
}

export function createWechatAuditPushClient({ cli, appId, envId }) {
  return {
    list: () => callWechatIde(cli, ['cloud_query_msg_push', '--appid', appId, '--action', 'list']),
    subscribe: async () => {
      const dir = mkdtempSync(join(tmpdir(), 'happyhome-wechat-push-'))
      const eventFile = join(dir, 'events.json')
      try {
        writeFileSync(eventFile, JSON.stringify([EVENT]), 'utf8')
        return await callWechatIde(cli, [
          'cloud_manage_msg_push', '--appid', appId, '--env', envId, '--function-name', WECHAT_AUDIT_EVENT_FUNCTION,
          '--action', 'subscribe', '--msg-type', 'event', '--event-types-file', eventFile,
        ])
      } finally {
        rmSync(eventFile, { force: true })
        rmdirSync(dir)
      }
    },
  }
}

function readBinding(result, envId) {
  if (result?.pushMode !== 'cloudfunction' || result.containerConfig?.qbase_open !== false ||
      !Array.isArray(result.callbacks) || typeof result.enable !== 'boolean') {
    throw new Error('Could not confirm WeChat cloud function push mode')
  }
  const isAuditEvent = (row) => row.msgType === 'event' && row.event === EVENT
  const auditBindings = result.callbacks.filter(isAuditEvent)
  if (auditBindings.length > 1 || auditBindings.some((row) =>
    row.env !== envId || row.functionName !== WECHAT_AUDIT_EVENT_FUNCTION)) {
    throw new Error('WeChat media audit is already bound to a different destination')
  }
  const otherBindings = result.callbacks.filter((row) => !isAuditEvent(row))
  if (!result.enable && otherBindings.some((row) => row.enable === true)) {
    throw new Error('Enabling WeChat push would also activate other event subscriptions')
  }
  return {
    active: result.enable && auditBindings[0]?.enable === true,
    otherBindings,
  }
}

export async function configureWechatAuditDirectPush({
  envId, appId, beforeUpdate, verifyClientDenied, pushClient,
  protect = protectWechatAuditPush, assertProtected = assertWechatAuditPushProtected, openFunction = openReleaseScfFunction,
}) {
  const initial = readBinding(await pushClient.list(), envId)
  const options = { envId, beforeUpdate }
  const access = await protect(options)
  await verifyClientDenied()
  await assertProtected(options)

  const current = readBinding(await pushClient.list(), envId)
  if (!current.active) {
    await beforeUpdate('subscribe')
    await pushClient.subscribe()
  }
  const final = readBinding(await pushClient.list(), envId)
  if (!final.active || [...initial.otherBindings, ...current.otherBindings].some((row) =>
    !final.otherBindings.some((after) => isDeepStrictEqual(after, row)))) {
    throw new Error('WeChat media audit subscription did not read back with existing bindings preserved')
  }
  await assertProtected(options)
  const fn = await openFunction({ ...options, functionName: WECHAT_AUDIT_EVENT_FUNCTION })
  const config = await fn.mergeEnvironment({ WX_APPID: appId, WX_MEDIA_AUDIT_DIRECT_ENABLED: '1' })
  return { access, functionConfigured: true, environmentChanged: config.changed, ordinaryClientDenied: true, subscriptionEnabled: true }
}
