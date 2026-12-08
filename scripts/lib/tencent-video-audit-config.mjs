import { randomBytes } from 'node:crypto'
import { openReleaseScfFunction } from './release-scf-function-config.mjs'
import { reconcileOwnedScfTimer } from './scf-owned-timer.mjs'

const TIMER_NAME = 'post-ci-video-audit-every-minute'
const TIMER_CRON = '0 * * * * * *'

export async function configureTencentMediaAudit({ enableVideo = false, enableAudioCover = false, ...options } = {}) {
  if (enableVideo !== true && enableAudioCover !== true) throw new Error('Select a Tencent CI media audit activation')
  const fn = await openReleaseScfFunction({ ...options, functionName: 'post' })
  const { detail, env } = await fn.readActive()
  if (detail.Role !== 'TCB_QcsRole') throw new Error('The post function must use the existing CloudBase runtime role for CI')
  const storage = fn.envInfo.Storages?.[0]
  if (!/^[-\w]+-\d+$/.test(storage?.Bucket || '') || !/^[a-z]+-[a-z\d-]+$/.test(storage?.Region || '')) {
    throw new Error('Could not confirm the CloudBase CI storage bucket and region')
  }
  const timerToken = env.TENCENT_CI_VIDEO_TIMER_TOKEN || randomBytes(24).toString('hex')
  if (timerToken.length < 32) throw new Error('The existing CI video timer token is too short')
  // Provision the timer before enabling paid submissions.
  const timer = await reconcileOwnedScfTimer(
    (action, params) => action === 'ListTriggers' ? fn.call(action, params) : fn.mutate(action, params),
    {
      functionName: 'post',
      namespace: fn.namespace,
      cron: TIMER_CRON,
      customArgument: timerToken,
      triggerName: TIMER_NAME,
      ownedTriggerNames: new Set([TIMER_NAME]),
      wait: options.wait,
    },
  )
  const config = await fn.mergeEnvironment({
    TENCENT_CI_BUCKET: storage.Bucket,
    TENCENT_CI_REGION: storage.Region,
    TENCENT_CI_VIDEO_TIMER_TOKEN: timerToken,
    ...(enableVideo === true ? { TENCENT_CI_VIDEO_ENABLED: '1' } : {}),
    ...(enableAudioCover === true ? { TENCENT_CI_AUDIO_COVER_ENABLED: '1', TENCENT_CI_ENV_ID: options.envId } : {}),
  })
  return { changed: config.changed || timer.changed, timer: TIMER_NAME }
}
