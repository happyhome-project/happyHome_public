import { isDeepStrictEqual } from 'node:util'
import { createReleaseCloudBaseManager } from './release-scf-function-config.mjs'

const FUNCTION_NAME = 'wechat-media-audit-event'
const ROUTE_PAGE_SIZE = 50
const TRIGGER_PAGE_SIZE = 20
const HTTP_TRIGGER_TYPES = new Set(['http', 'apigw', 'clb'])

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function hasRequestId(result) {
  return typeof result?.RequestId === 'string' && result.RequestId.length > 0
}

async function call(service, action, param) {
  try {
    return await service.call({ Action: action, Param: param })
  } catch {
    throw new Error(`Could not verify CloudBase audit push access (${action})`)
  }
}

async function readFunctionRules(tcb, envId) {
  const result = await call(tcb, 'DescribeSecurityRule', { EnvId: envId, ResourceType: 'FUNCTION' })
  if (!hasRequestId(result) || result.AclTag !== 'CUSTOM' || typeof result.Rule !== 'string') {
    throw new Error('Could not read the existing custom CloudBase function security rules')
  }
  let rules
  try {
    rules = JSON.parse(result.Rule)
  } catch {
    throw new Error('CloudBase function security rules are not valid JSON')
  }
  if (!isObject(rules) || !Object.hasOwn(rules, '*') || !isObject(rules['*']) || !Object.hasOwn(rules['*'], 'invoke')
    || (Object.hasOwn(rules, FUNCTION_NAME) && !isObject(rules[FUNCTION_NAME]))) {
    throw new Error('CloudBase function security rules do not have the expected rule structure')
  }
  return rules
}

async function assertNoGatewayRoute(tcb, envId) {
  const routeIds = new Set()
  let total
  do {
    const offset = routeIds.size
    const page = await call(tcb, 'DescribeCloudBaseGWAPI', {
      ServiceId: envId,
      EnableUnion: true,
      Offset: offset,
      Limit: ROUTE_PAGE_SIZE,
    })
    if (!hasRequestId(page) || !Array.isArray(page.APISet) || !Number.isSafeInteger(page.Total)
      || page.Total < offset || page.Offset !== offset || (total !== undefined && total !== page.Total)
      || page.APISet.length > ROUTE_PAGE_SIZE || page.APISet.length > page.Total - offset
      || (offset < page.Total && page.APISet.length === 0)) {
      throw new Error('Could not verify the complete CloudBase HTTP Gateway route list')
    }
    total = page.Total
    for (const route of page.APISet) {
      if (route?.EnvId !== envId || route.ServiceId !== envId || typeof route.Name !== 'string' || !route.Name
        || typeof route.APIId !== 'string' || !route.APIId || routeIds.has(route.APIId)) {
        throw new Error('Could not verify the CloudBase HTTP Gateway route target')
      }
      if (route.Name.toLowerCase() === FUNCTION_NAME) {
        throw new Error('The WeChat audit Event function must have no CloudBase HTTP Gateway route')
      }
      routeIds.add(route.APIId)
    }
  } while (routeIds.size < total)
}

async function assertNoScfHttpTrigger(scf, target) {
  const triggerIds = new Set()
  let total
  // An unfiltered ListTriggers covers HTTP URLs for all versions and aliases.
  do {
    const offset = triggerIds.size
    const page = await call(scf, 'ListTriggers', { ...target, Offset: offset, Limit: TRIGGER_PAGE_SIZE })
    if (!hasRequestId(page) || !Array.isArray(page.Triggers) || !Number.isSafeInteger(page.TotalCount)
      || page.TotalCount < offset || (total !== undefined && total !== page.TotalCount)
      || page.Triggers.length > TRIGGER_PAGE_SIZE || page.Triggers.length > page.TotalCount - offset
      || (offset < page.TotalCount && page.Triggers.length === 0)) {
      throw new Error('Could not verify the complete SCF trigger list for the WeChat audit Event function')
    }
    total = page.TotalCount
    for (const trigger of page.Triggers) {
      if (typeof trigger?.Type !== 'string' || !trigger.Type.trim()
        || typeof trigger.Qualifier !== 'string' || !trigger.Qualifier
        || typeof trigger.TriggerName !== 'string' || !trigger.TriggerName) {
        throw new Error('Could not verify the SCF trigger target for the WeChat audit Event function')
      }
      const triggerId = JSON.stringify([trigger.Qualifier, trigger.TriggerName, trigger.Type])
      if (triggerIds.has(triggerId)) throw new Error('Could not verify unique SCF triggers for the WeChat audit Event function')
      if (HTTP_TRIGGER_TYPES.has(trigger.Type.trim().toLowerCase())) {
        throw new Error('The WeChat audit Event function must have no SCF HTTP trigger')
      }
      triggerIds.add(triggerId)
    }
  } while (triggerIds.size < total)
}

async function openAccessCheck(envId, managerFactory) {
  if (typeof envId !== 'string' || !envId) throw new Error('WeChat audit push protection requires the release environment')
  const app = managerFactory(envId)
  const tcb = app.commonService('tcb')
  const env = await call(tcb, 'DescribeEnvInfo', { EnvId: envId })
  const info = env?.EnvInfo?.EnvBaseInfo
  const engines = Array.isArray(info?.Meta) ? info.Meta.filter(row => row?.Key === 'authz_engine') : null
  const namespace = info?.Functions?.[0]?.Namespace
  if (!hasRequestId(env) || info?.EnvId !== envId || !namespace || !engines
    || engines.length > 1 || (engines.length === 1 && engines[0].Value !== 'authpolicy')
    || !Array.isArray(info.PostgreSQL) || info.PostgreSQL.length !== 0) {
    throw new Error('WeChat audit push protection requires a verified legacy CloudBase authorization engine')
  }

  const scf = app.commonService('scf')
  const target = { Namespace: namespace, FunctionName: FUNCTION_NAME }
  const detail = await call(scf, 'GetFunction', { ...target, ShowCode: 'FALSE' })
  if (!hasRequestId(detail) || detail.FunctionName !== FUNCTION_NAME || detail.Namespace !== namespace
    || detail.Type !== 'Event' || detail.Status !== 'Active') {
    throw new Error('Could not verify the active WeChat audit Event function')
  }
  await assertNoScfHttpTrigger(scf, target)

  // Legacy HTTP API defaults deny ordinary roles. Only rely on those defaults
  // when the control plane confirms that there are no custom policy entries.
  const lowcode = app.commonService('lowcode', '2021-01-08')
  const policies = await call(lowcode, 'DescribeResourcePolicyList', { EnvId: envId, ResourceType: 'policy' })
  if (!hasRequestId(policies) || policies.SkippedReason || ![0, '0'].includes(policies.Data?.Total)
    || !Array.isArray(policies.Data?.PolicyList) || policies.Data.PolicyList.length !== 0) {
    throw new Error('Could not verify the default HTTP API deny for ordinary CloudBase roles')
  }
  await assertNoGatewayRoute(tcb, envId)
  return tcb
}

async function readProtected(envId, managerFactory, expectedRules) {
  const tcb = await openAccessCheck(envId, managerFactory)
  const rules = await readFunctionRules(tcb, envId)
  if (rules[FUNCTION_NAME]?.invoke !== false || (expectedRules && !isDeepStrictEqual(rules, expectedRules))) {
    throw new Error('Could not read back the protected WeChat audit FUNCTION rule')
  }
  return { legacyClientDenied: true, httpApiOrdinaryRolesDenied: true, httpGatewayUnbound: true, scfHttpTriggerAbsent: true }
}

export async function assertWechatAuditPushProtected({ envId, managerFactory = createReleaseCloudBaseManager } = {}) {
  return readProtected(envId, managerFactory)
}

export async function protectWechatAuditPush({ envId, beforeUpdate, managerFactory = createReleaseCloudBaseManager } = {}) {
  if (typeof beforeUpdate !== 'function') throw new Error('WeChat audit push protection requires a release mutation guard')
  const tcb = await openAccessCheck(envId, managerFactory)
  const rules = await readFunctionRules(tcb, envId)
  const changed = rules[FUNCTION_NAME]?.invoke !== false
  const protectedRules = changed ? { ...rules, [FUNCTION_NAME]: { ...rules[FUNCTION_NAME], invoke: false } } : rules
  if (changed) {
    await beforeUpdate('ModifySecurityRule')
    if (!isDeepStrictEqual(await readFunctionRules(tcb, envId), rules)) {
      throw new Error('CloudBase function security rules changed during release fencing')
    }
    const result = await call(tcb, 'ModifySecurityRule', {
      EnvId: envId,
      ResourceType: 'FUNCTION',
      AclTag: 'CUSTOM',
      Rule: JSON.stringify(protectedRules),
    })
    if (!hasRequestId(result)) throw new Error('CloudBase did not acknowledge the WeChat audit FUNCTION rule update')
  }
  return { changed, ...await readProtected(envId, managerFactory, protectedRules) }
}
