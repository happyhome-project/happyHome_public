import { setTimeout } from 'node:timers/promises'
import { isDeepStrictEqual } from 'node:util'
import CloudBase from '@cloudbase/manager-node'
import { resolveCloudBaseReleaseCredentials } from './cloudbase-release-store.mjs'

export function createReleaseCloudBaseManager(envId) {
  const credentials = resolveCloudBaseReleaseCredentials()
  if (credentials.envId !== envId) throw new Error('CloudBase function configuration must match the release lock environment')
  return new CloudBase(credentials)
}

function readFunctionEnvironment(detail) {
  const rows = detail?.Environment?.Variables
  if (!Array.isArray(rows)) throw new Error('CloudBase function environment is unavailable')
  const values = new Map()
  for (const row of rows) {
    if (!row?.Key || typeof row.Key !== 'string' || typeof row.Value !== 'string' || row.ValueFrom || values.has(row.Key)) {
      throw new Error('Could not preserve all existing CloudBase function environment variables')
    }
    values.set(row.Key, row.Value)
  }
  return Object.fromEntries(values)
}

export async function openReleaseScfFunction({
  envId, functionName, beforeUpdate, managerFactory = createReleaseCloudBaseManager, wait = () => setTimeout(1000),
}) {
  if (!envId || typeof beforeUpdate !== 'function') {
    throw new Error('CloudBase function configuration requires a release environment and mutation guard')
  }
  const app = managerFactory(envId)
  let envInfo
  try {
    ({ EnvInfo: envInfo } = await app.env.getEnvInfo())
  } catch {
    throw new Error('Could not read CloudBase environment for ' + functionName)
  }
  const namespace = envInfo?.Functions?.[0]?.Namespace
  if (envInfo?.EnvId !== envId || !namespace) {
    throw new Error('Could not confirm CloudBase function namespace for this release environment')
  }
  const scf = app.commonService('scf')
  const functionTarget = { Namespace: namespace, FunctionName: functionName }
  async function call(Action, fields = {}) {
    try {
      return await scf.call({ Action, Param: { ...fields, ...functionTarget } })
    } catch {
      throw new Error('CloudBase request failed (' + Action + ') for ' + functionName)
    }
  }
  async function readActive(expected) {
    for (let attempt = 0; attempt < 30; attempt += 1) {
      if (attempt > 0) await wait()
      const detail = await call('GetFunction', { ShowCode: 'FALSE' })
      if (detail?.FunctionName !== functionName || detail.Namespace !== namespace) {
        throw new Error('CloudBase returned a different function for ' + functionName)
      }
      if (detail.Status === 'Active') {
        const env = readFunctionEnvironment(detail)
        if (!expected || isDeepStrictEqual(env, expected)) return { detail, env }
      } else if (!['Creating', 'Updating', 'Publishing'].includes(detail.Status)) {
        throw new Error('CloudBase function could not become active: ' + functionName)
      }
    }
    throw new Error('Timed out waiting for active CloudBase function environment readback: ' + functionName)
  }
  async function mutate(action, fields) {
    await beforeUpdate(action)
    return await call(action, fields)
  }
  async function mergeEnvironment(target) {
    const { env } = await readActive()
    const merged = { ...env, ...target }
    if (isDeepStrictEqual(env, merged)) return { changed: false }
    const Variables = Object.entries(merged).map(([Key, Value]) => ({ Key, Value }))
    // SCF updates only the supplied fields. The manager convenience method also sends CLS settings.
    await mutate('UpdateFunctionConfiguration', { Environment: { Variables } })
    await readActive(merged)
    return { changed: true }
  }
  return { envInfo, namespace, readActive, mergeEnvironment, call, mutate }
}
