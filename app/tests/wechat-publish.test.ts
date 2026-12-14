import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { PublishPackage } from '../src/shared/types'

let root = ''
let workspace = ''
let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: Record<string, unknown>): Response {
  return { json: async () => body } as unknown as Response
}

function makePackage(): PublishPackage {
  const dir = path.join(workspace, 'output', 'service-demo')
  fs.mkdirSync(dir, { recursive: true })
  const mediaPath = path.join(dir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  return {
    id: 'service-task',
    name: 'service demo',
    dir,
    mediaPath,
    mediaType: 'source',
    clips: [],
    copy: {
      douyin: { title: '', body: '', tags: '', cover: '' },
      xiaohongshu: { title: '', body: '', tags: '', cover: '' },
      shipinhao: { title: '', body: '', tags: '', cover: '' },
      fuwuhao: {
        title: '服务号标题',
        body: '服务号正文',
        tags: '#服务号',
        cover: '服务号封面文字'
      }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z',
    status: 'pending',
    platforms: {
      douyin: { channel: 'browser_rpa', status: 'pending' },
      xiaohongshu: { channel: 'browser_rpa', status: 'pending' },
      shipinhao: { channel: 'browser_rpa', status: 'pending' },
      fuwuhao: { channel: 'wechat_service_api', status: 'pending' }
    },
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z'
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-wechat-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  process.env.WECHAT_APP_ID = 'appid'
  process.env.WECHAT_APP_SECRET = 'secret'
  fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
  delete process.env.WB_ROOT
  delete process.env.WECHAT_APP_ID
  delete process.env.WECHAT_APP_SECRET
  delete process.env.WECHAT_API_BASE
  fs.rmSync(root, { recursive: true, force: true })
})

test('服务号适配器完成素材、草稿和发布提交', async () => {
  const { createWeChatServiceAdapter, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  const pkg = makePackage()
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/cgi-bin/token')) return jsonResponse({ access_token: 'token-1', expires_in: 7200 })
    if (url.includes('/material/add_material') && url.includes('type=image')) {
      return jsonResponse({ media_id: 'cover-id' })
    }
    if (url.includes('/material/add_material') && url.includes('type=video')) {
      return jsonResponse({ media_id: 'video-id' })
    }
    if (url.includes('/draft/add')) return jsonResponse({ media_id: 'draft-id' })
    if (url.includes('/freepublish/submit')) {
      return jsonResponse({ publish_id: 'publish-1', url: 'https://mp.weixin.qq.com/s/demo' })
    }
    throw new Error(`unexpected url: ${url}`)
  })

  const adapter = createWeChatServiceAdapter()
  const result = await adapter.publish({ package: pkg, platform: 'fuwuhao' })

  expect(result.url).toBe('https://mp.weixin.qq.com/s/demo')
  expect(result.message).toContain('publish-1')
  expect(fetchMock).toHaveBeenCalledTimes(5)

  const urls = fetchMock.mock.calls.map((call) => String(call[0]))
  expect(urls[0]).toContain('/cgi-bin/token')
  expect(urls[1]).toContain('/material/add_material')
  expect(urls[2]).toContain('/material/add_material')
  expect(urls[3]).toContain('/draft/add')
  expect(urls[4]).toContain('/freepublish/submit')
  expect(fs.existsSync(path.join(pkg.dir, 'wechat-cover.png'))).toBe(true)
})

test('微信 API 错误转为可读失败原因', async () => {
  const { createWeChatServiceAdapter, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  fetchMock.mockResolvedValue(jsonResponse({ errcode: 40001, errmsg: 'invalid credential' }))
  const adapter = createWeChatServiceAdapter()

  await expect(adapter.publish({ package: makePackage(), platform: 'fuwuhao' }))
    .rejects.toThrow('微信获取 access token失败：40001 invalid credential')
})

test('未配置凭据时不请求微信 API', async () => {
  delete process.env.WECHAT_APP_ID
  delete process.env.WECHAT_APP_SECRET
  const { createWeChatServiceAdapter, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  const adapter = createWeChatServiceAdapter()

  await expect(adapter.publish({ package: makePackage(), platform: 'fuwuhao' }))
    .rejects.toThrow('服务号未配置')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('服务号连通性检查只请求 token 且不返回 token', async () => {
  const { checkWeChatServiceAccountConnectivity, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  fetchMock.mockImplementation(async (input: RequestInfo | URL) => {
    const url = String(input)
    if (url.includes('/cgi-bin/token')) return jsonResponse({ access_token: 'secret-token', expires_in: 7200 })
    throw new Error(`unexpected url: ${url}`)
  })

  const result = await checkWeChatServiceAccountConnectivity()
  expect(result.apiBase).toBe('https://api.weixin.qq.com')
  expect(JSON.stringify(result)).not.toContain('secret-token')
  const urls = fetchMock.mock.calls.map((call) => String(call[0]))
  expect(urls).toHaveLength(1)
  expect(urls[0]).toContain('/cgi-bin/token')
})

test('服务号连通性检查暴露微信 IP 白名单错误但不显示 token', async () => {
  const { checkWeChatServiceAccountConnectivity, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  fetchMock.mockResolvedValue(jsonResponse({
    errcode: 40164,
    errmsg: 'invalid ip 3.19.188.106, not in whitelist'
  }))

  await expect(checkWeChatServiceAccountConnectivity())
    .rejects.toThrow('微信获取 access token失败：40164 invalid ip 3.19.188.106, not in whitelist')
  expect(fetchMock.mock.calls.map((call) => String(call[0]))).toEqual([
    expect.stringContaining('/cgi-bin/token')
  ])
})
