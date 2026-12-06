const mockUploadFile = jest.fn()
const mockDeleteFile = jest.fn()
const mockGetTempFileURL = jest.fn()
const mockGetUploadMetadata = jest.fn()
const mockTcbDownloadFile = jest.fn()
const mockTcbUploadFile = jest.fn()
const mockHttpsRequest = jest.fn()

jest.mock('node:https', () => ({
  request: (...args: unknown[]) => mockHttpsRequest(...args),
}))

jest.mock('wx-server-sdk', () => ({
  init: jest.fn(),
  DYNAMIC_CURRENT_ENV: 'test',
  uploadFile: (...args: any[]) => mockUploadFile(...args),
  deleteFile: (...args: any[]) => mockDeleteFile(...args),
  getTempFileURL: (...args: any[]) => mockGetTempFileURL(...args),
}))

jest.mock('@cloudbase/node-sdk', () => ({
  __esModule: true,
  default: {
    SYMBOL_CURRENT_ENV: Symbol.for('SYMBOL_CURRENT_ENV'),
    init: jest.fn(() => ({
      downloadFile: (...args: any[]) => mockTcbDownloadFile(...args),
      getUploadMetadata: (...args: any[]) => mockGetUploadMetadata(...args),
      uploadFile: (...args: any[]) => mockTcbUploadFile(...args),
    })),
  },
}))

import { uploadFile, deleteFile, getTempUrl, inspectRemoteObject, materializeFile, requestUploadMetadata } from '../storage'
import { deriveMemberVideoScope, finalizeMemberArchiveVideoContent } from '../member-video-upload'
import { finalizeMemberArchiveAudioContent } from '../member-audio-upload'

beforeEach(() => jest.clearAllMocks())

describe('uploadFile', () => {
  test('上传文件返回 fileID', async () => {
    mockUploadFile.mockResolvedValue({ fileID: 'cloud://env/path/file.png' })

    const result = await uploadFile('path/file.png', Buffer.from('data'))

    expect(mockUploadFile).toHaveBeenCalledWith({
      cloudPath: 'path/file.png',
      fileContent: expect.any(Buffer),
    })
    expect(result).toBe('cloud://env/path/file.png')
  })

  test('上传失败时错误向上传播', async () => {
    mockUploadFile.mockRejectedValue(new Error('quota exceeded'))
    await expect(uploadFile('path/file.png', Buffer.from('data'))).rejects.toThrow('quota exceeded')
  })
})

describe('deleteFile', () => {
  test('删除文件列表', async () => {
    mockDeleteFile.mockResolvedValue({
      fileList: [
        { fileID: 'fileID-1', status: 0, errMsg: 'ok' },
        { fileID: 'fileID-2', status: 0 },
      ],
    })

    await deleteFile(['fileID-1', 'fileID-2'])

    expect(mockDeleteFile).toHaveBeenCalledWith({ fileList: ['fileID-1', 'fileID-2'] })
  })

  test('任一文件返回失败状态时整体失败，调用方不能误删重试记录', async () => {
    mockDeleteFile.mockResolvedValue({
      fileList: [
        { fileID: 'fileID-1', status: 0, errMsg: 'ok' },
        { fileID: 'fileID-2', status: -1, errMsg: 'permission denied' },
      ],
    })

    await expect(deleteFile(['fileID-1', 'fileID-2']))
      .rejects.toThrow('fileID-2')
  })

  test('缺少逐文件回执时 fail closed', async () => {
    mockDeleteFile.mockResolvedValue({ fileList: [{ fileID: 'fileID-1', status: 0 }] })

    await expect(deleteFile(['fileID-1', 'fileID-2']))
      .rejects.toThrow('fileID-2')
  })
})

describe('materializeFile', () => {
  test('downloads the source bytes in the cloud function and uploads them to the server-selected path', async () => {
    const bytes = Buffer.from('video-bytes')
    mockTcbDownloadFile.mockImplementation(async ({ tempFilePath }: { tempFilePath: string }) => {
      await require('fs/promises').writeFile(tempFilePath, bytes)
      return { tempFilePath }
    })
    mockTcbUploadFile.mockImplementation(async ({ fileContent }: { fileContent: NodeJS.ReadableStream }) => {
      const chunks: Buffer[] = []
      for await (const chunk of fileContent as any) chunks.push(Buffer.from(chunk))
      expect(Buffer.concat(chunks)).toEqual(bytes)
      return { fileID: 'cloud://env/posts/member-videos-finalized/final.mp4' }
    })

    await expect(materializeFile(
      'cloud://env/posts/member-videos/pending.mp4',
      'posts/member-videos-finalized/final.mp4',
    )).resolves.toBe('cloud://env/posts/member-videos-finalized/final.mp4')

    expect(mockTcbDownloadFile).toHaveBeenCalledWith({
      fileID: 'cloud://env/posts/member-videos/pending.mp4',
      tempFilePath: expect.stringMatching(/happyhome-member-video-/),
    })
    expect(mockTcbUploadFile).toHaveBeenCalledWith({
      cloudPath: 'posts/member-videos-finalized/final.mp4',
      fileContent: expect.objectContaining({ pipe: expect.any(Function) }),
    })
  })
})

describe('getTempUrl', () => {
  test('获取临时访问 URL', async () => {
    mockGetTempFileURL.mockResolvedValue({
      fileList: [{ tempFileURL: 'https://tmp.wx.com/file.png' }],
    })

    const url = await getTempUrl('cloud://env/file.png')

    expect(mockGetTempFileURL).toHaveBeenCalledWith({ fileList: ['cloud://env/file.png'] })
    expect(url).toBe('https://tmp.wx.com/file.png')
  })
})

describe('archive media metadata without global fetch', () => {
  const openid = 'test-member'
  const communityId = 'test-community'
  const scope = deriveMemberVideoScope(openid, communityId)
  const host = 'https://fixture.cos.ap-shanghai.myqcloud.com'
  const responseDestroyed = jest.fn()
  let fetchDescriptor: PropertyDescriptor | undefined

  const deps = {
    requestUploadMetadata,
    getTempUrl,
    inspectRemoteObject,
    materializeFile: async (_source: string, target: string) => 'cloud://env/' + target,
    now: () => 1234,
    randomId: () => 'fixture',
  }

  function reply(statusCode: number, headers: Record<string, string> = {}) {
    mockHttpsRequest.mockImplementationOnce((_url, _options, respond) => ({
      once: jest.fn(),
      end: () => respond({ statusCode, headers, destroy: responseDestroyed }),
    }))
  }

  beforeEach(() => {
    fetchDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'fetch')
    Reflect.deleteProperty(globalThis, 'fetch')
    expect(globalThis.fetch).toBeUndefined()
    mockGetUploadMetadata.mockImplementation(async ({ cloudPath }) => ({
      data: { fileId: 'cloud://env/' + cloudPath },
    }))
    mockGetTempFileURL.mockImplementation(async ({ fileList: [fileID] }) => ({
      fileList: [{ tempFileURL: host + '/' + fileID.slice('cloud://env/'.length) + '?signature=fixture' }],
    }))
  })

  afterEach(() => {
    if (fetchDescriptor) Object.defineProperty(globalThis, 'fetch', fetchDescriptor)
    mockHttpsRequest.mockReset()
  })

  test('validates the video and cover before and after copying them to finalized paths', async () => {
    const video = `posts/member-videos/${scope}/clip.mp4`
    const cover = `posts/member-video-covers/${scope}/cover.jpg`
    const finalizedVideo = `posts/member-videos-finalized/${scope}/1234_fixture.mp4`
    const finalizedCover = `posts/member-video-covers-finalized/${scope}/1234_fixture.jpg`
    const videoHeaders = { 'content-type': 'video/mp4', 'content-length': '444' }
    const coverHeaders = { 'content-type': 'image/jpeg', 'content-length': '123' }
    reply(200, videoHeaders)
    reply(200, videoHeaders)
    reply(200, coverHeaders)
    reply(200, coverHeaders)

    const content = await finalizeMemberArchiveVideoContent({
      videos: [{ source: 'cos', fileID: 'cloud://env/' + video, cover: 'cloud://env/' + cover }],
    }, openid, communityId, deps)

    expect(content.videos).toEqual([{
      source: 'cos', fileID: 'cloud://env/' + finalizedVideo, cover: 'cloud://env/' + finalizedCover,
    }])
    expect(mockHttpsRequest.mock.calls.map(([url, options]) => [url, options.method])).toEqual(
      [video, finalizedVideo, cover, finalizedCover].map(path => [host + '/' + path + '?signature=fixture', 'HEAD']),
    )
    expect(responseDestroyed).toHaveBeenCalledTimes(4)
  })

  test('uses bounded ranged GET for an audio source that rejects HEAD and validates its finalized file', async () => {
    const audio = `posts/member-audios/${scope}/clip.mp3`
    const finalizedAudio = `posts/member-audios-finalized/${scope}/1234_fixture.mp3`
    reply(405)
    reply(206, { 'content-type': 'audio/mpeg', 'content-length': '1', 'content-range': 'bytes 0-0/832' })
    reply(200, { 'content-type': 'audio/mpeg', 'content-length': '832' })

    const { content } = await finalizeMemberArchiveAudioContent({
      title: 'Audio post',
      audios: [{ title: 'First track', fileID: 'cloud://env/' + audio, duration: 12, size: 1, ext: 'mp3' }],
    }, openid, communityId, deps)

    expect(content.audios).toEqual([{
      title: 'First track', fileID: 'cloud://env/' + finalizedAudio, duration: 12, size: 832, ext: 'mp3',
    }])
    expect(mockHttpsRequest).toHaveBeenNthCalledWith(2, host + '/' + audio + '?signature=fixture',
      expect.objectContaining({ method: 'GET', headers: { Range: 'bytes=0-0' } }),
      expect.any(Function),
    )
    expect(responseDestroyed).toHaveBeenCalledTimes(3)
  })

  test('destroys a stalled HEAD request without starting a ranged GET after the deadline', async () => {
    jest.useFakeTimers()
    const destroy = jest.fn()
    mockHttpsRequest.mockReturnValue({ once: jest.fn(), end: jest.fn(), destroy })
    try {
      const result = expect(inspectRemoteObject(host + '/stalled.mp4'))
        .rejects.toThrow('读取上传文件元数据超时')
      await jest.advanceTimersByTimeAsync(5000)
      await result
      expect(destroy).toHaveBeenCalledTimes(1)
      expect(mockHttpsRequest).toHaveBeenCalledTimes(1)
    } finally {
      jest.useRealTimers()
    }
  })
})

describe('requestUploadMetadata', () => {
  test('通过 CloudBase Node SDK 申请浏览器直传参数', async () => {
    mockGetUploadMetadata.mockResolvedValue({
      data: {
        fileId: 'cloud://env/posts/videos/a.mp4',
        url: 'https://cos/upload',
        token: 'session-token',
        authorization: 'signature',
        cosFileId: 'cos-file-id',
      },
    })

    const result = await requestUploadMetadata('posts/videos/a.mp4')

    expect(mockGetUploadMetadata).toHaveBeenCalledWith({ cloudPath: 'posts/videos/a.mp4' })
    expect(result).toEqual({
      cloudPath: 'posts/videos/a.mp4',
      fileId: 'cloud://env/posts/videos/a.mp4',
      url: 'https://cos/upload',
      token: 'session-token',
      authorization: 'signature',
      cosFileId: 'cos-file-id',
    })
  })
})
