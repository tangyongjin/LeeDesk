import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AnalyticsSnapshot } from '../src/shared/types'

const fetchMock = vi.fn()
let root = ''
let workspace = ''

function jsonOk(body: unknown): Response {
  return {
    ok: true,
    json: async () => body
  } as Response
}

function snapshot(platform: 'douyin' | 'fuwuhao', externalCommentId?: string): AnalyticsSnapshot {
  const now = new Date('2026-12-14T00:00:00.000Z').toISOString()
  return {
    comments: [
      {
        id: 'c1',
        platform,
        externalCommentId,
        author: '用户A',
        text: '测试评论',
        replySuggestion: '测试回复',
        status: 'suggested',
        createdAt: now
      }
    ]
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-comment-send-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  process.env.WECHAT_APP_ID = 'test-app-id'
  process.env.WECHAT_APP_SECRET = 'test-app-secret'
  process.env.WECHAT_API_BASE = 'https://wx.example.com'
  fetchMock.mockReset()
  vi.stubGlobal('fetch', fetchMock)
})

afterEach(async () => {
  vi.resetModules()
  vi.unstubAllGlobals()
  delete process.env.WB_ROOT
  delete process.env.WECHAT_APP_ID
  delete process.env.WECHAT_APP_SECRET
  delete process.env.WECHAT_API_BASE
  fs.rmSync(root, { recursive: true, force: true })
})

test('未确认和未注册平台都不能发送', async () => {
  const { importAnalyticsSnapshot, suggestCommentReply, confirmCommentReply, sendCommentReply, getAnalyticsOverview } =
    await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot('douyin'))

  await expect(sendCommentReply('c1')).rejects.toThrow('评论必须先人工确认后才能发送')
  await suggestCommentReply('c1', '新回复')
  await confirmCommentReply('c1')

  await expect(sendCommentReply('c1')).rejects.toThrow('douyin 评论回复发送适配器未接入')
  expect(getAnalyticsOverview().comments[0]?.status).toBe('confirmed')
})

test('服务号回复成功后状态变为已发送', async () => {
  const { importAnalyticsSnapshot, registerCommentSender, confirmCommentReply, sendCommentReply, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { createWeChatCommentSender, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')

  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot(snapshot('fuwuhao', 'wx-comment-1'))
  registerCommentSender('fuwuhao', createWeChatCommentSender())
  await confirmCommentReply('c1')

  fetchMock
    .mockResolvedValueOnce(jsonOk({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonOk({ errcode: 0, errmsg: 'ok' }))

  const sent = await sendCommentReply('c1')
  expect(sent.status).toBe('sent')
  expect(sent.sentAt).toBeTruthy()

  expect(fetchMock).toHaveBeenCalledTimes(2)
  expect(String(fetchMock.mock.calls[0]?.[0])).toBe('https://wx.example.com/cgi-bin/token?grant_type=client_credential&appid=test-app-id&secret=test-app-secret')
  expect(String(fetchMock.mock.calls[1]?.[0])).toBe('https://wx.example.com/cgi-bin/comment/reply/add?access_token=token-1')
  expect(fetchMock.mock.calls[1]?.[1]).toMatchObject({
    method: 'POST',
    body: JSON.stringify({ user_comment_id: 'wx-comment-1', content: '测试回复' })
  })
  expect(getAnalyticsOverview().comments[0]?.status).toBe('sent')
})

test('服务号缺少外部评论 ID 时不调用 API', async () => {
  const { importAnalyticsSnapshot, registerCommentSender, confirmCommentReply, sendCommentReply, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { createWeChatCommentSender, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')

  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot(snapshot('fuwuhao'))
  registerCommentSender('fuwuhao', createWeChatCommentSender())
  await confirmCommentReply('c1')

  await expect(sendCommentReply('c1')).rejects.toThrow('服务号评论缺少 externalCommentId')
  expect(fetchMock).not.toHaveBeenCalled()
  expect(getAnalyticsOverview().comments[0]?.status).toBe('confirmed')
})

test('服务号 API 失败时保持人工确认状态', async () => {
  const { importAnalyticsSnapshot, registerCommentSender, confirmCommentReply, sendCommentReply, getAnalyticsOverview } =
    await import('../src/main/analytics')
  const { createWeChatCommentSender, resetWeChatTokenCacheForTests } =
    await import('../src/main/publish/adapters/wechat')

  resetWeChatTokenCacheForTests()
  await importAnalyticsSnapshot(snapshot('fuwuhao', 'wx-comment-1'))
  registerCommentSender('fuwuhao', createWeChatCommentSender())
  await confirmCommentReply('c1')

  fetchMock
    .mockResolvedValueOnce(jsonOk({ access_token: 'token-1', expires_in: 7200 }))
    .mockResolvedValueOnce(jsonOk({ errcode: 45001, errmsg: 'api unauthorized' }))

  await expect(sendCommentReply('c1')).rejects.toThrow('微信回复服务号评论失败：45001 api unauthorized')
  expect(getAnalyticsOverview().comments[0]?.status).toBe('confirmed')
})
