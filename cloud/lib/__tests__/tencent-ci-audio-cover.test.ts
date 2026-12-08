import {
  isTencentCiAudioJobId,
  parseTencentCiAudioJobCreated,
  parseTencentCiAudioJobStatus,
  parseTencentCiCloudObjectKey,
  parseTencentCiImageAuditResponse,
} from '../tencent-ci-audio-cover'

const ENV = 'cloudbase-env-test'
const BUCKET = 'media-test-1250000000'
const STORAGE = 'cloud://' + ENV + '.' + BUCKET + '/'
const AUDIO = 'posts/member-audios-finalized/scope_123/1234_aBc-9.mp3'
const COVER = 'posts/member-audio-covers-finalized/scope_123/1234_aBc-9.jpg'
const JOB = 'aa0123456789abcdef0123456789abcdef'
const OTHER_JOB = 'aa1123456789abcdef0123456789abcdef'

function image(fields: string): string {
  return '<?xml version="1.0" encoding="UTF-8"?><RecognitionResult>' + fields + '</RecognitionResult>'
}

function audio(fields: string, id = JOB, object = AUDIO): string {
  return '<Response><JobsDetail><JobId>' + id + '</JobId><Object>' + object + '</Object>' +
    fields + '</JobsDetail></Response>'
}

describe('Tencent CI cloud object identity', () => {
  it('extracts a canonical object key only from the configured environment and exact bucket', () => {
    expect(parseTencentCiCloudObjectKey(STORAGE + AUDIO, ENV, BUCKET)).toBe(AUDIO)
    expect(parseTencentCiCloudObjectKey(STORAGE + COVER, ENV, BUCKET)).toBe(COVER)
    expect(() => parseTencentCiCloudObjectKey(STORAGE + AUDIO, 'wrong-env', BUCKET)).toThrow(/outside/)
    expect(() => parseTencentCiCloudObjectKey(STORAGE + AUDIO, ENV, 'media-1250000000')).toThrow(/outside/)
    expect(() => parseTencentCiCloudObjectKey(STORAGE + AUDIO, '', BUCKET)).toThrow(/configuration/)
  })

  it.each([
    '//scope/cover.jpg', 'scope//cover.jpg', 'scope/cover.jpg/', 'scope/./cover.jpg',
    'scope/../cover.jpg', 'scope/%2e%2e/cover.jpg', 'scope%2fcover.jpg', 'scope\\cover.jpg',
    'scope/cover.jpg?token=value', 'scope/cover.jpg#fragment', 'scope/cover.jpg\n', '',
  ])('rejects noncanonical object suffix %p', (key) => {
    expect(() => parseTencentCiCloudObjectKey(STORAGE + key, ENV, BUCKET)).toThrow(/object key/)
  })
})

describe('Tencent CI synchronous cover result', () => {
  it.each([['0', 'pass'], ['1', 'rejected'], ['2', 'review']])('maps exact Result %s to %s', async (result, status) => {
    await expect(parseTencentCiImageAuditResponse(
      image('<CompressionResult>0</CompressionResult><Result>' + result + '</Result>'), COVER,
    )).resolves.toEqual({ status })
  })

  it('checks the exact Object and a usable JobId when returned', async () => {
    const receipt = image('<JobId>image-scan_1</JobId><State>Success</State><Object>' + COVER +
      '</Object><Result>0</Result><PornInfo><Code>0</Code><HitFlag>0</HitFlag></PornInfo>')
    await expect(parseTencentCiImageAuditResponse(receipt, COVER)).resolves.toEqual({ status: 'pass', jobId: 'image-scan_1' })
    await expect(parseTencentCiImageAuditResponse(receipt, AUDIO)).rejects.toThrow(/requested COS object/)
  })

  it.each([
    '<Result/>', '<Result>00</Result>', '<Result> 0 </Result>', '<Result>3</Result>', '<Result>0</Result><Result>1</Result>',
    '<Result signed="false">0</Result>', '<State>Submitted</State><Result>0</Result>',
    '<State>Failed</State><Result>0</Result>', '<Result>0</Result><Error/>',
    '<Result>0</Result><Code>AccessDenied</Code>', '<Result>0</Result><PornInfo><Code>1</Code></PornInfo>',
    '<Result>0</Result><PornInfo><Code>0</Code><Code>1</Code></PornInfo>',
    '<Result>0</Result><JobId>../../other</JobId>',
    '<Result>0</Result><Url>https://example.test/source</Url>',
  ])('fails closed for invalid or incomplete receipt %s', async (fields) => {
    await expect(parseTencentCiImageAuditResponse(image(fields), COVER)).rejects.toThrow()
  })

  it.each([
    image('<Result>0</Result>') + '<Error><Code>AccessDenied</Code></Error>',
    image('<Result>0</Result>') + 'trailing junk',
    '<!DOCTYPE RecognitionResult SYSTEM "file:///secrets"><RecognitionResult><Result>0</Result></RecognitionResult>',
    '<RecognitionResult><Other><Result>0</Result></Other></RecognitionResult>',
    '<RecognitionResult><Result>0</RecognitionResult>',
  ])('rejects an invalid XML document %p', async (payload) => {
    await expect(parseTencentCiImageAuditResponse(payload, COVER)).rejects.toThrow()
  })
})

describe('Tencent CI asynchronous audio result', () => {
  it('accepts documented audio ID prefixes and rejects untrusted IDs', () => {
    expect(isTencentCiAudioJobId(JOB)).toBe(true)
    expect(isTencentCiAudioJobId('sa' + JOB.slice(2))).toBe(true)
    expect(isTencentCiAudioJobId('va' + JOB.slice(2))).toBe(true)
    expect(isTencentCiAudioJobId('a_' + JOB.slice(2))).toBe(false)
    expect(isTencentCiAudioJobId(JOB + '/../../')).toBe(false)
    expect(isTencentCiAudioJobId(JOB + '\n')).toBe(false)
  })

  it.each(['Submitted', 'Auditing', 'Success'])('produces only a job ID after a %s submission', async (state) => {
    await expect(parseTencentCiAudioJobCreated(audio('<State>' + state + '</State>'), AUDIO)).resolves.toEqual({ jobId: JOB })
  })

  it.each([['0', 'pass'], ['1', 'rejected'], ['2', 'review']])('maps completed Result %s to %s', async (result, status) => {
    await expect(parseTencentCiAudioJobStatus(
      audio('<Code>Success</Code><State>Success</State><Result>' + result + '</Result>'), JOB, AUDIO,
    )).resolves.toEqual({ status })
  })

  it.each(['Submitted', 'Auditing'])('keeps %s pending even with a result field', async (state) => {
    await expect(parseTencentCiAudioJobStatus(
      audio('<State>' + state + '</State><Result>0</Result>'), JOB, AUDIO,
    )).resolves.toEqual({ status: 'pending' })
  })

  it('sends a failed authoritative job to review without treating a partial Result as approval', async () => {
    const failed = audio('<State>Failed</State><Code>DownloadFailed</Code><Result>0</Result>')
    await expect(parseTencentCiAudioJobStatus(failed, JOB, AUDIO)).resolves.toEqual({ status: 'review' })
    await expect(parseTencentCiAudioJobCreated(failed, AUDIO)).rejects.toThrow()
  })

  it('requires an exact job ID and an exact Object on both stages', async () => {
    const submitted = audio('<State>Submitted</State>')
    const complete = audio('<State>Success</State><Result>0</Result>')
    const missingObject = submitted.replace('<Object>' + AUDIO + '</Object>', '')
    await expect(parseTencentCiAudioJobCreated(audio('<State>Submitted</State>', '../outside'), AUDIO)).rejects.toThrow(/job ID/)
    await expect(parseTencentCiAudioJobCreated(missingObject, AUDIO)).rejects.toThrow(/requested COS object/)
    await expect(parseTencentCiAudioJobCreated(submitted, COVER)).rejects.toThrow(/requested COS object/)
    await expect(parseTencentCiAudioJobStatus(complete, OTHER_JOB, AUDIO)).rejects.toThrow(/requested audio job/)
    await expect(parseTencentCiAudioJobStatus(complete, JOB, COVER)).rejects.toThrow(/requested COS object/)
    await expect(parseTencentCiAudioJobStatus(missingObject, JOB, AUDIO)).rejects.toThrow(/requested COS object/)
  })

  it.each([
    '<State>Success</State>',
    '<State>Success</State><Result>00</Result>',
    '<State>Success</State><Result>0</Result><Result>0</Result>',
    '<State>Success</State><Code>AccessDenied</Code><Result>0</Result>',
    '<State>Done</State><Result>0</Result>',
  ])('rejects ambiguous or invalid audio statuses %s', async (fields) => {
    await expect(parseTencentCiAudioJobStatus(audio(fields), JOB, AUDIO)).rejects.toThrow()
  })
})
