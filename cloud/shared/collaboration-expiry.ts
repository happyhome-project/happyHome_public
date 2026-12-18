import { ACTIVITY_INVITE_SYSTEM_KEY, ACTIVITY_INVITE_WIDGET_IDS } from './activity-invite'
import { CARPOOL_SYSTEM_KEY, CARPOOL_WIDGET_IDS } from './collaboration-templates'

// The mini-program picker writes Beijing wall time. Preserve explicit ISO offsets.
export function collaborationTime(value: unknown): number {
  if (typeof value !== 'string') return NaN
  const time = value.trim().replace(' ', 'T')
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.test(time)) return NaN
  return Date.parse(/(Z|[+-]\d{2}:\d{2})$/.test(time) ? time : time + '+08:00')
}

export function homeExpiryTime(
  systemKey: string,
  post: { content?: Record<string, unknown>; eventStartsAt?: string },
): number {
  const content = post.content || {}
  let expiry = NaN
  if (systemKey === CARPOOL_SYSTEM_KEY) {
    expiry = collaborationTime(content[CARPOOL_WIDGET_IDS.departureTime])
  } else if (systemKey === ACTIVITY_INVITE_SYSTEM_KEY) {
    const { startsAt, endsAt } = ACTIVITY_INVITE_WIDGET_IDS
    expiry = collaborationTime(content[endsAt] || content[startsAt] || post.eventStartsAt)
  }
  // Keep untimed and malformed legacy cards visible.
  return Number.isFinite(expiry) ? expiry : Infinity
}
