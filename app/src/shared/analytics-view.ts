import type { AnalyticsAccountStatus, AnalyticsComment, AnalyticsRecord, WbPlatform } from './types'

export type AnalyticsPlatformFilter = WbPlatform | 'all'

export interface AnalyticsViewFilter {
  platform: AnalyticsPlatformFilter
  query: string
}

function matchesPlatform(platform: WbPlatform, filter: AnalyticsPlatformFilter): boolean {
  return filter === 'all' || platform === filter
}

function matchesQuery(query: string, values: Array<string | undefined>): boolean {
  const normalized = query.trim().toLowerCase()
  if (!normalized) return true
  return values.some((value) => typeof value === 'string' && value.toLowerCase().includes(normalized))
}

export function filterAnalyticsRecords(
  records: AnalyticsRecord[],
  filter: AnalyticsViewFilter
): AnalyticsRecord[] {
  return records.filter((record) => matchesPlatform(record.platform, filter.platform) && matchesQuery(filter.query, [
    record.id,
    record.contentTitle,
    record.externalContentId,
    record.packageId,
    record.taskId,
    record.contentUrl
  ]))
}

export function filterAnalyticsComments(
  comments: AnalyticsComment[],
  filter: AnalyticsViewFilter
): AnalyticsComment[] {
  return comments.filter((comment) => matchesPlatform(comment.platform, filter.platform) && matchesQuery(filter.query, [
    comment.id,
    comment.contentId,
    comment.author,
    comment.text,
    comment.externalCommentId
  ]))
}

export function filterAnalyticsAccounts(
  accounts: AnalyticsAccountStatus[],
  filter: AnalyticsViewFilter
): AnalyticsAccountStatus[] {
  return accounts.filter((account) => matchesPlatform(account.platform, filter.platform) && matchesQuery(filter.query, [
    account.accountName,
    account.qualificationName,
    account.message
  ]))
}
