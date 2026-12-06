import cloud from 'wx-server-sdk'
import { applyWechatMediaAuditResult } from '../../lib/content-audit'
import { parseWechatMediaAuditEvent } from '../../lib/wechat-callback'

const CLIENT_SOURCES = new Set(['wx_client', 'wx_devtools', 'wx_http'])

export const main = async (event: any) => {
  const appId = process.env.WX_APPID
  if (process.env.WX_MEDIA_AUDIT_DIRECT_ENABLED !== '1' || !appId ||
      event?.httpMethod || event?.MsgType !== 'event' || event.Event !== 'wxa_media_check' ||
      event.appid !== appId) return 'ignored'

  // The release denies client access before enabling this Event function.
  // Also refuse known client transports using the runtime context, never payload fields.
  const { APPID, SOURCE } = cloud.getWXContext()
  if ((APPID && APPID !== appId) || CLIENT_SOURCES.has(String(SOURCE || '').split(',')[0])) return 'ignored'

  let result
  try {
    if (event.errcode != null && event.errcode !== 0) throw new Error('WeChat media audit failed')
    result = parseWechatMediaAuditEvent(event, appId)
  } catch {
    console.warn('[wechat-media-audit-event]', 'invalid media audit result')
    return 'ignored'
  }

  try {
    const applied = await applyWechatMediaAuditResult(result)
    console.log('[wechat-media-audit-event]', JSON.stringify({
      event: 'media_audit_result',
      matched: applied.matched,
      refreshed: applied.refreshed,
      status: applied.status,
    }))
    return 'success'
  } catch {
    throw new Error('Could not store WeChat media audit result')
  }
}
