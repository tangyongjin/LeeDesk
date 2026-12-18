import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AnalyticsSnapshot } from '../src/shared/types'

let root = ''
let workspace = ''

function snapshot(): AnalyticsSnapshot {
  const now = new Date('2026-12-14T00:00:00.000Z').toISOString()
  const soon = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString()
  return {
    metrics: [
      {
        id: 'm1', platform: 'douyin', packageId: 'pkg-1', contentTitle: '抖音第一条',
        publishedAt: now, capturedAt: now, source: 'manual_import',
        metrics: { views: 1200, likes: 80, comments: 10, shares: 4, saves: 8, clicks: 30, conversions: 2, revenue: 12.345 }
      },
      {
        id: 'm2', platform: 'xiaohongshu', contentTitle: '小红书第一条',
        publishedAt: now, capturedAt: now, source: 'platform_api',
        metrics: { views: 300, likes: 20, comments: 2, shares: 1, saves: 3, clicks: 5, conversions: 1, revenue: 0 }
      }
    ],
    comments: [
      {
        id: 'c1', platform: 'douyin', packageId: 'pkg-1', author: '用户A',
        text: '这个切片在哪里能看到完整版？', replySuggestion: '完整版已放在主页，欢迎查看。',
        status: 'suggested', createdAt: now
      }
    ],
    accounts: [
      {
        platform: 'douyin', accountName: 'LeeDesk 主号', loginValid: false,
        loginCheckedAt: now, publishQuotaUsed: 5, publishQuotaLimit: 5,
        qualificationName: '认证资质', qualificationExpiresAt: soon, updatedAt: now
      }
    ]
  }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-analytics-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('导入平台快照并生成四平台聚合', async () => {
  const { importAnalyticsSnapshot } = await import('../src/main/analytics')
  const overview = await importAnalyticsSnapshot(snapshot())

  expect(overview.summary.posts).toBe(2)
  expect(overview.summary.metrics.views).toBe(1500)
  expect(overview.summary.metrics.revenue).toBe(12.35)
  expect(overview.summary.byPlatform.douyin.views).toBe(1200)
  expect(overview.summary.byPlatform.xiaohongshu.posts).toBe(1)
  expect(overview.summary.byPlatform.shipinhao.posts).toBe(0)
  expect(overview.summary.comments.suggested).toBe(1)
  expect(overview.summary.accounts.loginInvalid).toBe(1)
  expect(overview.summary.accounts.quotaExhausted).toBe(1)
  expect(overview.summary.accounts.qualificationExpiring).toBe(1)
  expect(fs.existsSync(path.join(workspace, 'analytics', 'metrics.json'))).toBe(true)
  expect(fs.existsSync(path.join(workspace, 'analytics', 'comments.json'))).toBe(true)
  expect(fs.existsSync(path.join(workspace, 'analytics', 'accounts.json'))).toBe(true)
})

test('重复导入按 ID 合并且不重复计数', async () => {
  const { importAnalyticsSnapshot, getAnalyticsOverview } = await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot())
  const second = snapshot()
  if (second.metrics?.[0].metrics) second.metrics[0].metrics.views = 2000
  await importAnalyticsSnapshot(second)
  const overview = getAnalyticsOverview()
  expect(overview.info.records).toBe(2)
  expect(overview.summary.metrics.views).toBe(2300)
})

test('评论回复必须人工确认后才能进入已确认状态', async () => {
  const { importAnalyticsSnapshot, suggestCommentReply, confirmCommentReply } = await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot())

  const suggested = await suggestCommentReply('c1', '完整版已经更新到主页。')
  expect(suggested.status).toBe('suggested')
  const confirmed = await confirmCommentReply('c1')
  expect(confirmed.status).toBe('confirmed')
  expect(confirmed.confirmedReply).toBe('完整版已经更新到主页。')
  expect(confirmed.confirmedAt).toBeTruthy()

  const { skipComment } = await import('../src/main/analytics')
  const skipped = skipComment('c1')
  expect(skipped.status).toBe('skipped')
})

test('缺少回复建议时不能人工确认', async () => {
  const { importAnalyticsSnapshot, confirmCommentReply } = await import('../src/main/analytics')
  const data = snapshot()
  data.comments![0].replySuggestion = undefined
  await importAnalyticsSnapshot(data)
  expect(() => confirmCommentReply('c1')).toThrow('请先填写回复并人工确认')
})

test('账号资质临近到期会被计数提醒', async () => {
  const { importAnalyticsSnapshot } = await import('../src/main/analytics')
  const overview = await importAnalyticsSnapshot(snapshot())
  expect(overview.summary.accounts.qualificationExpiring).toBe(1)
})

test('业务数据损坏时备份文件并抛出可定位错误', async () => {
  const { importAnalyticsSnapshot, resetAnalyticsStoreForTests, getAnalyticsOverview } = await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot())
  const metricsFile = path.join(workspace, 'analytics', 'metrics.json')
  fs.writeFileSync(metricsFile, '{bad json')
  resetAnalyticsStoreForTests()

  expect(() => getAnalyticsOverview()).toThrow(/业务数据损坏/)
  const backup = fs.readdirSync(path.join(workspace, 'analytics')).find((name) => name.startsWith('metrics.json.corrupt-'))
  expect(backup).toBeTruthy()
})

test('导出业务数据快照且不共享内部数组', async () => {
  const { importAnalyticsSnapshot, exportAnalyticsSnapshot } = await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot())
  const exported = exportAnalyticsSnapshot()
  expect(exported.metrics).toHaveLength(2)
  expect(exported.comments).toHaveLength(1)
  expect(exported.accounts).toHaveLength(1)
  exported.metrics[0]!.contentTitle = '已修改'
  expect(fs.readFileSync(path.join(workspace, 'analytics', 'metrics.json'), 'utf-8')).not.toContain('已修改')
})
