import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AnalyticsRecord } from '../src/shared/types'

let root = ''
let workspace = ''
let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: Record<string, unknown>): Response {
  return { json: async () => body } as unknown as Response
}

function record(externalContentId?: string): AnalyticsRecord {
  const now = new Date('2026-12-14T00:00:00.000Z').toISOString()
  return {
    id: 'service-record-1',
    platform: 'fuwuhao',
    contentTitle: '服务号文章',
    externalContentId,
    publishedAt: now,
    capturedAt: now,
    source: 'manual_import',
    metrics: {
      views: 10, likes: 1, comments: 2, shares: 0,
      saves: 0, clicks: 0, conversions: 0, revenue: 0
    }
  }
}

function commentPayload(): Record<string, unknown> {
  return {
    errcode: 0,
    errmsg: 'ok',
    total: 2,
    comment: [
      {
        user_comment_id: 2001,
        comment: {
          comment_content: '写得很好',
          comment_time: 1765700000,
          nickname: '书雪竹'
        }
      },
      {
        user_comment_id: '2002',
        comment_content: '服务号评论兼容字段',
        comment_time: 1765700100
      },
      {
        user_comment_id: 2003,
        comment: { comment_content: '' }
      }
    ]
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-fuwuhao-comments-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  process.env.WECHAT_APP_ID = 'test-app-id'
  process.env.WECHAT_APP_SECRET = 'test-app-secret'
  process.env.WECHAT_API_BASE = 'https://wx.example.com'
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

test('未配置服务号凭据时不调用 API', async () => {
  delete process.env.WECHAT_APP_ID
  delete process.env.WECHAT_APP_SECRET
  const { importAnalyticsSnapshot, collectServiceAccountComments, getAnalyticsOverview } =
    await import('../src/main/analytics')
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  await expect(collectServiceAccountComments('service-record-1'))
    .rejects.toThrow('服务号未配置')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(getAnalyticsOverview().comments).toHaveLength(0)
})

test('服务号记录缺少文章 ID 时不调用 API', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountComments, getAnalyticsOverview } =
    await import('../src/main/analytics')
  await importAnalyticsSnapshot({ metrics: [record()] })

  await expect(collectServiceAccountComments('service-record-1'))
    .rejects.toThrow('服务号表现数据缺少 externalContentId')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(getAnalyticsOverview().comments).toHaveLength(0)
})

test('服务号评论成功解析并幂等合并', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountComments, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { resetWeChatTokenCacheForTests } = await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  fetchMock
    .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonResponse(commentPayload()))

  const first = await collectServiceAccountComments('service-record-1')
  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/cgi-bin/token')
  expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://wx.example.com/cgi-bin/comment/list?access_token=token-1')
  expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
    method: 'POST',
    body: JSON.stringify({ msg_data_id: 'msg-1', begin: 0, count: 50, type: 0 })
  })
  expect(first.comments).toHaveLength(2)
  expect(first.comments.find((comment) => comment.id === 'fuwuhao:msg-1:2001')).toMatchObject({
    id: 'fuwuhao:msg-1:2001',
    platform: 'fuwuhao',
    contentId: 'msg-1',
    externalCommentId: '2001',
    author: '书雪竹',
    text: '写得很好',
    status: 'pending'
  })
  expect(first.comments.find((comment) => comment.id === 'fuwuhao:msg-1:2001')?.createdAt)
    .toBe(new Date(1765700000 * 1000).toISOString())
  expect(first.comments.find((comment) => comment.id === 'fuwuhao:msg-1:2002')).toMatchObject({
    id: 'fuwuhao:msg-1:2002',
    externalCommentId: '2002',
    author: '微信用户'
  })

  fetchMock.mockResolvedValueOnce(jsonResponse(commentPayload()))
  const second = await collectServiceAccountComments('service-record-1')
  expect(fetchMock).toHaveBeenCalledTimes(3)
  expect(second.comments).toHaveLength(2)
  expect(getAnalyticsOverview().comments).toHaveLength(2)
})

test('服务号评论 API 失败时不写入评论', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountComments, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { resetWeChatTokenCacheForTests } = await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  fetchMock
    .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonResponse({ errcode: 45001, errmsg: 'api unauthorized' }))

  await expect(collectServiceAccountComments('service-record-1'))
    .rejects.toThrow('微信采集服务号评论失败：45001 api unauthorized')
  expect(getAnalyticsOverview().comments).toHaveLength(0)
})
