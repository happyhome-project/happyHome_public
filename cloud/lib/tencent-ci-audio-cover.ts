import { parseStringPromise } from 'xml2js'

type CiAuditVerdict = 'pass' | 'review' | 'rejected'
type XmlRecord = Record<string, unknown>

const ENV_ID = /^[a-z0-9][a-z0-9-]*$/
const BUCKET = /^[a-z0-9][a-z0-9-]*-[0-9]+$/
const OBJECT_SEGMENT = /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*$/
const AUDIO_JOB_ID = /^(?:aa|sa|va)[a-f0-9]{32}$/i
const IMAGE_JOB_ID = /^[A-Za-z0-9_-]{1,128}$/
const XML_ENVELOPE = 'TencentCiAuditEnvelope'

function isCanonicalObjectKey(key: string): boolean {
  return typeof key === 'string' && key.length <= 850 && key.split('/').every(segment => OBJECT_SEGMENT.test(segment))
}

export function parseTencentCiCloudObjectKey(fileId: unknown, envId: string, bucket: string): string {
  if (typeof envId !== 'string' || !ENV_ID.test(envId) || typeof bucket !== 'string' || !BUCKET.test(bucket)) {
    throw new Error('Invalid Tencent CI storage configuration')
  }
  const prefix = 'cloud://' + envId + '.' + bucket + '/'
  if (typeof fileId !== 'string' || !fileId.startsWith(prefix)) {
    throw new Error('Tencent CI media file is outside the configured cloud storage')
  }
  const object = fileId.slice(prefix.length)
  if (!isCanonicalObjectKey(object)) {
    throw new Error('Invalid Tencent CI object key')
  }
  return object
}

export function isTencentCiAudioJobId(value: unknown): value is string {
  return typeof value === 'string' && AUDIO_JOB_ID.test(value)
}

function isRecord(value: unknown): value is XmlRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOwn(record: XmlRecord, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(record, key)
}

function readContainer(value: unknown): XmlRecord {
  if (!isRecord(value) || hasOwn(value, '$') || hasOwn(value, '_')) {
    throw new Error('Invalid Tencent CI response element')
  }
  return value
}

function readElement(record: XmlRecord, key: string): unknown {
  if (!hasOwn(record, key)) return undefined
  const values = record[key]
  if (!Array.isArray(values) || values.length !== 1) {
    throw new Error('Duplicate or invalid Tencent CI response field: ' + key)
  }
  return values[0]
}

function readText(record: XmlRecord, key: string): string | undefined {
  const value = readElement(record, key)
  if (value !== undefined && typeof value !== 'string') {
    throw new Error('Invalid Tencent CI response field: ' + key)
  }
  return value
}

async function readDocument(xml: string, rootName: string): Promise<XmlRecord> {
  const payload = xml.trim().replace(/^<\?xml\s+[^?]*\?>\s*/, '')
  if (/<(?:!DOCTYPE|!ENTITY|\?|\/?TencentCiAuditEnvelope(?=[\s/>]))/i.test(payload)) {
    throw new Error('Invalid Tencent CI XML response')
  }
  let parsed: XmlRecord
  try {
    // xml2js otherwise completes on the first root and can ignore trailing XML.
    parsed = await parseStringPromise('<' + XML_ENVELOPE + '>' + payload + '</' + XML_ENVELOPE + '>', {
      strict: true,
      explicitArray: true,
    })
  } catch {
    throw new Error('Invalid Tencent CI XML response')
  }
  const envelope = readContainer(parsed[XML_ENVELOPE])
  if (Object.keys(envelope).length !== 1) {
    throw new Error('Expected one Tencent CI response document')
  }
  return readContainer(readElement(envelope, rootName))
}

function assertNoError(record: XmlRecord, acceptedCodes: readonly string[]) {
  const code = readText(record, 'Code')
  const errorCode = readText(record, 'ErrorCode')
  if (hasOwn(record, 'Error') || (code !== undefined && !acceptedCodes.includes(code)) ||
      (errorCode !== undefined && !acceptedCodes.includes(errorCode))) {
    throw new Error('Tencent CI reported an audit error')
  }
}

function assertObject(record: XmlRecord, expectedObject: string, required: boolean) {
  const object = readText(record, 'Object')
  const url = readText(record, 'Url')
  if (!isCanonicalObjectKey(expectedObject) || (required && object === undefined) ||
      (object !== undefined && object !== expectedObject) || url) {
    throw new Error('Tencent CI response does not match the requested COS object')
  }
}

function readVerdict(record: XmlRecord): CiAuditVerdict {
  switch (readText(record, 'Result')) {
    case '0': return 'pass'
    case '1': return 'rejected'
    case '2': return 'review'
    default: throw new Error('Tencent CI did not return an explicit audit result')
  }
}

export async function parseTencentCiImageAuditResponse(
  body: string,
  expectedObject: string,
): Promise<{ status: CiAuditVerdict; jobId?: string }> {
  const result = await readDocument(body, 'RecognitionResult')
  assertNoError(result, ['0', 'Success'])
  const state = readText(result, 'State')
  if (state !== undefined && state !== 'Success') {
    throw new Error('Tencent CI image audit did not succeed')
  }

  // Tencent's synchronous ObjectKey example omits the Object echo.
  assertObject(result, expectedObject, false)
  for (const [field, values] of Object.entries(result)) {
    if (!field.endsWith('Info') || !Array.isArray(values)) continue
    for (const value of values) {
      if (isRecord(value)) assertNoError(value, ['0'])
    }
  }

  const status = readVerdict(result)
  const jobId = readText(result, 'JobId')
  if (jobId === undefined) return { status }
  if (!IMAGE_JOB_ID.test(jobId)) throw new Error('Invalid Tencent CI image job ID')
  return { status, jobId }
}

async function readAudioJob(body: string, expectedObject: string) {
  const response = await readDocument(body, 'Response')
  assertNoError(response, ['Success'])
  const job = readContainer(readElement(response, 'JobsDetail'))
  assertObject(job, expectedObject, true)
  const jobId = readText(job, 'JobId')
  if (!isTencentCiAudioJobId(jobId)) throw new Error('Invalid Tencent CI audio job ID')
  return { job, jobId, state: readText(job, 'State') }
}

export async function parseTencentCiAudioJobCreated(body: string, expectedObject: string): Promise<{ jobId: string }> {
  const { job, jobId, state } = await readAudioJob(body, expectedObject)
  assertNoError(job, ['Success'])
  if (state !== 'Submitted' && state !== 'Auditing' && state !== 'Success') {
    throw new Error('Tencent CI did not accept the audio audit job')
  }
  return { jobId }
}

export async function parseTencentCiAudioJobStatus(
  body: string,
  expectedJobId: string,
  expectedObject: string,
): Promise<{ status: 'pending' | CiAuditVerdict }> {
  const { job, jobId, state } = await readAudioJob(body, expectedObject)
  if (jobId !== expectedJobId) throw new Error('Tencent CI response does not match the requested audio job')
  if (state === 'Failed') return { status: 'review' }
  assertNoError(job, ['Success'])

  switch (state) {
    case 'Submitted':
    case 'Auditing':
      return { status: 'pending' }
    case 'Success':
      return { status: readVerdict(job) }
    default:
      throw new Error('Tencent CI returned an unknown audio job state')
  }
}
