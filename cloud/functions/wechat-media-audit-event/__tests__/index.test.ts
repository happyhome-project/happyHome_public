jest.mock('wx-server-sdk', () => ({ getWXContext: jest.fn() }))
jest.mock('../../../lib/content-audit', () => ({ applyWechatMediaAuditResult: jest.fn() }))

import cloud from 'wx-server-sdk'
import { applyWechatMediaAuditResult } from '../../../lib/content-audit'
import { main } from '../index'

const appId = 'wx-release'
const payload = {
  MsgType: 'event',
  Event: 'wxa_media_check',
  ToUserName: 'gh-release',
  appid: appId,
  trace_id: 'trace-audio',
  version: 2,
  errcode: 0,
  result: { suggest: 'pass', label: 100 },
}
const getWXContext = jest.mocked(cloud.getWXContext)
const apply = jest.mocked(applyWechatMediaAuditResult)

beforeEach(() => {
  jest.clearAllMocks()
  process.env.WX_APPID = appId
  process.env.WX_MEDIA_AUDIT_DIRECT_ENABLED = '1'
  getWXContext.mockReturnValue({ APPID: appId })
  apply.mockResolvedValue({ success: true, matched: 1, refreshed: 1, status: 'pass' })
  jest.spyOn(console, 'log').mockImplementation(() => undefined)
  jest.spyOn(console, 'warn').mockImplementation(() => undefined)
})

afterEach(() => {
  jest.restoreAllMocks()
  delete process.env.WX_APPID
  delete process.env.WX_MEDIA_AUDIT_DIRECT_ENABLED
})

test('applies the version 2 event from the private CloudBase binding', async () => {
  await expect(main(payload)).resolves.toBe('success')
  expect(apply).toHaveBeenCalledWith({ traceId: 'trace-audio', suggest: 'pass', label: 100 })
  expect(JSON.stringify(jest.mocked(console.log).mock.calls)).not.toContain('trace-audio')
})

test('requires explicit activation', async () => {
  delete process.env.WX_MEDIA_AUDIT_DIRECT_ENABLED
  await expect(main(payload)).resolves.toBe('ignored')
  expect(apply).not.toHaveBeenCalled()
})

test.each([
  {},
  { ...payload, httpMethod: 'POST' },
  { ...payload, appid: undefined },
  { ...payload, appid: 'wx-other' },
  { ...payload, Event: 'other' },
  { ...payload, errcode: -1008 },
  { ...payload, result: null },
])('ignores unrecognized or failed audit events %#', async (event) => {
  await expect(main(event)).resolves.toBe('ignored')
  expect(apply).not.toHaveBeenCalled()
})

test.each(['wx_client', 'wx_devtools', 'wx_http', 'wx_client,scf'])('ignores runtime caller %s', async (SOURCE) => {
  getWXContext.mockReturnValue({ APPID: appId, SOURCE })
  await expect(main({ ...payload, SOURCE: 'wx_trigger' })).resolves.toBe('ignored')
  expect(apply).not.toHaveBeenCalled()
})

test('rejects another app in the runtime context', async () => {
  getWXContext.mockReturnValue({ APPID: 'wx-other' })
  await expect(main(payload)).resolves.toBe('ignored')
  expect(apply).not.toHaveBeenCalled()
})

test('surfaces persistence failure without returning provider data', async () => {
  apply.mockRejectedValue(new Error('database details'))
  await expect(main(payload)).rejects.toThrow('Could not store WeChat media audit result')
})
