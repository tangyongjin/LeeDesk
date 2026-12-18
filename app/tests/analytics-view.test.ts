import { describe, expect, it } from 'vitest'
import { filterAnalyticsAccounts, filterAnalyticsComments, filterAnalyticsRecords } from '../src/shared/analytics-view'
import type { AnalyticsComment, AnalyticsRecord } from '../src/shared/types'

function record(overrides: Partial<AnalyticsRecord> = {}): AnalyticsRecord {
  return {
    id: 'metric-1',
    platform: 'douyin',
    contentTitle: '工作台上线',
    externalContentId: 'douyin-content-1',
    packageId: 'package-1',
    taskId: 'task-1',
    contentUrl: 'https://example.com/video',
    publishedAt: '2026-12-18T00:00:00.000Z',
    capturedAt: '2026-12-18T00:00:00.000Z',
    source: 'manual_import',
    metrics: {
      views: 100, likes: 10, comments: 2, shares: 3,
      saves: 4, clicks: 5, conversions: 1, revenue: 0
    },
    ...overrides
  }
}

function comment(overrides: Partial<AnalyticsComment> = {}): AnalyticsComment {
  return {
    id: 'comment-1',
    platform: 'fuwuhao',
    contentId: 'fuwuhao-content-1',
    author: '李小姐',
    text: '很好用',
    externalCommentId: 'wx-comment-1',
    status: 'pending',
    createdAt: '2026-12-18T00:00:00.000Z',
    ...overrides
  }
}

describe('analytics view filters', () => {
  it('keeps original order and returns everything for the default filter', () => {
    const records = [record({ id: 'b' }), record({ id: 'a' })]
    const comments = [comment({ id: 'b' }), comment({ id: 'a' })]
    const filter = { platform: 'all' as const, query: '' }
    expect(filterAnalyticsRecords(records, filter)).toEqual(records)
    expect(filterAnalyticsComments(comments, filter)).toEqual(comments)
  })

  it('filters both records and comments by platform', () => {
    const records = [record(), record({ id: 'wx', platform: 'fuwuhao' })]
    const comments = [comment(), comment({ id: 'dy', platform: 'douyin', contentId: 'douyin-content-1' })]
    const filter = { platform: 'fuwuhao' as const, query: '' }
    expect(filterAnalyticsRecords(records, filter).map((item) => item.id)).toEqual(['wx'])
    expect(filterAnalyticsComments(comments, filter).map((item) => item.id)).toEqual(['comment-1'])
  })

  it('searches record titles, IDs and links with trimmed case-insensitive matching', () => {
    const records = [
      record(),
      record({ id: 'other', contentTitle: '另一条内容', externalContentId: 'other-content', packageId: 'other-package', taskId: 'other-task' }),
      record({ id: 'link', contentTitle: '外部链接记录', externalContentId: 'link-content', packageId: 'link-package', taskId: 'link-task', contentUrl: 'https://Example.com/Post' })
    ]
    expect(filterAnalyticsRecords(records, { platform: 'all', query: ' 上线 ' }).map((item) => item.id)).toEqual(['metric-1'])
    expect(filterAnalyticsRecords(records, { platform: 'all', query: 'DOUYIN-CONTENT-1' }).map((item) => item.id)).toEqual(['metric-1'])
    expect(filterAnalyticsRecords(records, { platform: 'all', query: 'example.com/post' }).map((item) => item.id)).toEqual(['link'])
  })

  it('combines platform and keyword filters for comments', () => {
    const comments = [
      comment(),
      comment({ id: 'other', platform: 'fuwuhao', author: '用户B', text: '另一个问题' })
    ]
    const result = filterAnalyticsComments(comments, { platform: 'fuwuhao', query: '好用' })
    expect(result.map((item) => item.id)).toEqual(['comment-1'])
  })
})

it('account states follow platform and keyword filters', () => {
  const accounts = [
    {
      platform: 'douyin' as const,
      accountName: '主号',
      loginValid: false,
      publishQuotaUsed: 1,
      publishQuotaLimit: 5
    },
    {
      platform: 'fuwuhao' as const,
      accountName: '服务号',
      loginValid: true,
      publishQuotaUsed: 0,
      publishQuotaLimit: 5,
      qualificationName: '认证资质'
    }
  ]
  expect(filterAnalyticsAccounts(accounts, { platform: 'fuwuhao', query: '' })).toEqual([accounts[1]])
  expect(filterAnalyticsAccounts(accounts, { platform: 'fuwuhao', query: '认证' })).toEqual([accounts[1]])
  expect(filterAnalyticsAccounts(accounts, { platform: 'all', query: '主号' })).toEqual([accounts[0]])
})
