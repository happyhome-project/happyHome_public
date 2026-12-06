import { readFileSync } from 'node:fs'
import { createHash, randomBytes } from 'node:crypto'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { assertWechatAuditHttpAccess, WECHAT_AUDIT_CALLBACK, WECHAT_AUDIT_CALLBACK_PATH } from './cloudbase-http-function.mjs'
import { createReleaseCloudBaseManager, openReleaseScfFunction } from './release-scf-function-config.mjs'
import { buildWechatAuditFunctionEnvs } from './wechat-audit-env.mjs'

function validateSource(source, expectedAppId) {
  const values = buildWechatAuditFunctionEnvs(WECHAT_AUDIT_CALLBACK, {}, source)
  if (!expectedAppId || values.WX_APPID !== expectedAppId) {
    throw new Error('WX_APPID must match the release Mini Program app ID')
  }
  return values
}

export function readWechatAuditCallbackEnv({ expectedAppId, env = process.env, home = homedir() } = {}) {
  let fileValues = {}
  try {
    fileValues = parseEnv(readFileSync(join(home, '.happyhome', 'cam.env'), 'utf8'))
  } catch (error) {
    if (error?.code !== 'ENOENT') throw new Error('Could not read WeChat audit configuration from ~/.happyhome/cam.env')
  }
  return validateSource({
    WX_APPID: env.WX_APPID || fileValues.WX_APPID,
    WX_MESSAGE_TOKEN: env.WX_MESSAGE_TOKEN || fileValues.WX_MESSAGE_TOKEN,
  }, expectedAppId)
}

export async function configureWechatAuditCallback({
  expectedAppId,
  source,
  ...options
} = {}) {
  const target = validateSource(source, expectedAppId)
  const fn = await openReleaseScfFunction({ ...options, functionName: WECHAT_AUDIT_CALLBACK })
  return fn.mergeEnvironment(target)
}

export async function verifyWechatAuditCallback({
  envId, source, expectedAppId, request = fetch, managerFactory = createReleaseCloudBaseManager,
}) {
  const { WX_MESSAGE_TOKEN: token } = validateSource(source, expectedAppId)
  const { access } = managerFactory(envId)
  const [paths, domains] = await Promise.all([
    access.getAccessList({ path: WECHAT_AUDIT_CALLBACK_PATH }),
    access.getDomainList(),
  ])
  assertWechatAuditHttpAccess(paths)
  const domain = domains?.DefaultDomain || ''
  if (!domain.startsWith(envId + '.') || !/^[a-z\d.-]+\.(?:tcloudbase\.com|cloudbaseapp\.cn)$/.test(domain)) {
    throw new Error('Could not confirm the default WeChat callback HTTPS domain')
  }
  const url = new URL(`https://${domain}${WECHAT_AUDIT_CALLBACK_PATH}`)
  const timestamp = String(Math.floor(Date.now() / 1000))
  const nonce = randomBytes(12).toString('hex')
  const echostr = randomBytes(12).toString('hex')
  const signature = createHash('sha1').update([token, timestamp, nonce].sort().join('')).digest('hex')
  const options = { redirect: 'error', signal: AbortSignal.timeout(6000) }
  const unsigned = await request(url, options).catch(() => null)
  await unsigned?.body?.cancel()
  if (unsigned?.status !== 403) throw new Error('Unsigned WeChat callback verification did not reject the request')
  url.search = new URLSearchParams({ timestamp, nonce, echostr, signature }).toString()
  const signed = await request(url, options).catch(() => null)
  if (signed?.status !== 200 || await signed.text() !== echostr) {
    throw new Error('Signed WeChat callback verification did not echo the challenge')
  }
  return { unsignedStatus: 403, signedStatus: 200 }
}
