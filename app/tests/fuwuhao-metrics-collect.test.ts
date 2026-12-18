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
      views: 0, likes: 0, comments: 0, shares: 0,
      saves: 0, clicks: 0, conversions: 0, revenue: 0
    }
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-fuwuhao-metrics-'))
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

test('未配置服务号凭据时不调用表现数据 API', async () => {
  delete process.env.WECHAT_APP_ID
  delete process.env.WECHAT_APP_SECRET
  const { importAnalyticsSnapshot, collectServiceAccountMetrics, getAnalyticsOverview } =
    await import('../src/main/analytics')
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  await expect(collectServiceAccountMetrics('service-record-1'))
    .rejects.toThrow('服务号未配置')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(getAnalyticsOverview().records[0]?.source).toBe('manual_import')
})

test('服务号记录缺少文章 ID 时不调用表现数据 API', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountMetrics, getAnalyticsOverview } =
    await import('../src/main/analytics')
  await importAnalyticsSnapshot({ metrics: [record()] })

  await expect(collectServiceAccountMetrics('service-record-1'))
    .rejects.toThrow('服务号表现数据缺少 externalContentId')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(getAnalyticsOverview().records[0]?.source).toBe('manual_import')
})

test('服务号表现数据成功解析并合并', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountMetrics } =
    await import('../src/main/analytics')
  const { resetWeChatTokenCacheForTests } = await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  fetchMock
    .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonResponse({
      errcode: 0,
      errmsg: 'ok',
      list: [{
        msgid: 'msg-1_1',
        detail_list: [{
          stat_date: '2026-12-14',
          read_user: 1234,
          share_user: 8,
          like_user: 56,
          comment_count: 7,
          collection_user: 9,
          redirect_ori_page_user: 6
        }]
      }]
    }))

  const overview = await collectServiceAccountMetrics('service-record-1')
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/cgi-bin/token')
  expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://wx.example.com/datacube/getarticletotaldetail?access_token=token-1')
  expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
    method: 'POST',
    body: JSON.stringify({ begin_date: '2026-12-14', end_date: '2026-12-14' })
  })
  const updated = overview.records[0]
  expect(updated?.source).toBe('platform_api')
  expect(updated?.metrics).toMatchObject({
    views: 1234,
    likes: 56,
    comments: 7,
    shares: 8,
    saves: 9,
    clicks: 6
  })
  expect(updated?.capturedAt).not.toBe('2026-12-14T00:00:00.000Z')
})

test('找不到服务号文章数据时不更新表现记录', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountMetrics, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { resetWeChatTokenCacheForTests } = await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  fetchMock
    .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonResponse({ errcode: 0, errmsg: 'ok', list: [{ msg_data_id: 'other' }] }))

  await expect(collectServiceAccountMetrics('service-record-1'))
    .rejects.toThrow('找不到服务号文章表现数据：msg-1（2026-12-14）')
  const updated = getAnalyticsOverview().records[0]
  expect(updated?.source).toBe('manual_import')
  expect(updated?.metrics.views).toBe(0)
})

test('服务号表现数据 API 失败时不更新表现记录', async () => {
  const { importAnalyticsSnapshot, collectServiceAccountMetrics, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { resetWeChatTokenCacheForTests } = await import('../src/main/publish/adapters/wechat')
  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot({ metrics: [record('msg-1')] })

  fetchMock
    .mockResolvedValueOnce(jsonResponse({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonResponse({ errcode: 45001, errmsg: 'api unauthorized' }))

  await expect(collectServiceAccountMetrics('service-record-1'))
    .rejects.toThrow('微信采集服务号表现数据失败：45001 api unauthorized')
  const updated = getAnalyticsOverview().records[0]
  expect(updated?.source).toBe('manual_import')
  expect(updated?.metrics.views).toBe(0)
})
