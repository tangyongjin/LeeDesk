import fs from 'node:fs'
import path from 'node:path'
import type {
  AnalyticsAccountStatus,
  AnalyticsComment,
  AnalyticsCommentStatus,
  AnalyticsMetrics,
  AnalyticsOverview,
  AnalyticsRecord,
  AnalyticsSnapshot,
  AnalyticsSource,
  AnalyticsSummary,
  AnalyticsWorkspaceInfo,
  WbPlatform
} from '../../shared/types'

const PLATFORMS: WbPlatform[] = ['douyin', 'xiaohongshu', 'shipinhao', 'fuwuhao']

export interface CommentSendInput {
  comment: AnalyticsComment
  reply: string
}

export interface CommentSendResult {
  url?: string
  message?: string
}

export interface CommentSender {
  send(input: CommentSendInput): Promise<CommentSendResult>
}

const commentSenders = new Map<WbPlatform, CommentSender>()

export function registerCommentSender(platform: WbPlatform, sender: CommentSender): void {
  commentSenders.set(platform, sender)
}

interface AnalyticsStore {
  metrics: AnalyticsRecord[]
  comments: AnalyticsComment[]
  accounts: AnalyticsAccountStatus[]
}

const emptyMetrics: AnalyticsMetrics = {
  views: 0, likes: 0, comments: 0, shares: 0,
  saves: 0, clicks: 0, conversions: 0, revenue: 0
}

let store: AnalyticsStore | null = null

function getWorkspace(): string {
  return process.env['WB_ROOT']
    ?? process.env['LEEDesk_WORKSPACE']
    ?? path.join(process.cwd(), 'workbench')
}

function getAnalyticsDir(): string {
  return path.join(getWorkspace(), 'analytics')
}

function getMetricsFile(): string { return path.join(getAnalyticsDir(), 'metrics.json') }
function getCommentsFile(): string { return path.join(getAnalyticsDir(), 'comments.json') }
function getAccountsFile(): string { return path.join(getAnalyticsDir(), 'accounts.json') }

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function isValidDate(value: unknown): boolean {
  return typeof value === 'string' && value.length > 0 && !Number.isNaN(new Date(value).getTime())
}

function normalizeMetrics(value: unknown): AnalyticsMetrics {
  const raw = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  const result = { ...emptyMetrics }
  for (const key of Object.keys(emptyMetrics) as Array<keyof AnalyticsMetrics>) {
    const number = Number(raw[key] ?? 0)
    if (Number.isFinite(number) && number >= 0) result[key] = key === 'revenue' ? Math.round(number * 100) / 100 : Math.round(number)
  }
  return result
}

function normalizePlatform(value: unknown): WbPlatform {
  if (typeof value !== 'string' || !PLATFORMS.includes(value as WbPlatform)) {
    throw new Error(`数据运营平台不正确：${String(value)}`)
  }
  return value as WbPlatform
}

function normalizeSource(value: unknown): AnalyticsSource {
  const allowed: AnalyticsSource[] = ['manual_import', 'platform_api', 'browser_rpa']
  return allowed.includes(value as AnalyticsSource) ? value as AnalyticsSource : 'manual_import'
}

function normalizeRecord(raw: unknown, index: number): AnalyticsRecord {
  const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const id = String(item.id ?? '').trim()
  const title = String(item.contentTitle ?? item.title ?? '').trim()
  if (!id) throw new Error(`第 ${index + 1} 条表现数据缺少 id`)
  if (!title) throw new Error(`表现数据 ${id} 缺少 contentTitle`)
  return {
    id,
    platform: normalizePlatform(item.platform),
    packageId: typeof item.packageId === 'string' && item.packageId ? item.packageId : undefined,
    taskId: typeof item.taskId === 'string' && item.taskId ? item.taskId : undefined,
    contentTitle: title,
    contentUrl: typeof item.contentUrl === 'string' && item.contentUrl ? item.contentUrl : undefined,
    externalContentId: typeof item.externalContentId === 'string' && item.externalContentId.trim()
      ? item.externalContentId.trim()
      : undefined,
    publishedAt: isValidDate(item.publishedAt) ? String(item.publishedAt) : new Date(0).toISOString(),
    capturedAt: isValidDate(item.capturedAt) ? String(item.capturedAt) : new Date().toISOString(),
    source: normalizeSource(item.source),
    metrics: normalizeMetrics(item.metrics)
  }
}

function normalizeComment(raw: unknown, index: number): AnalyticsComment {
  const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const id = String(item.id ?? '').trim()
  const author = String(item.author ?? '').trim()
  const text = String(item.text ?? '').trim()
  if (!id) throw new Error(`第 ${index + 1} 条评论缺少 id`)
  if (!author) throw new Error(`评论 ${id} 缺少 author`)
  if (!text) throw new Error(`评论 ${id} 缺少 text`)
  const status: AnalyticsCommentStatus = ['pending', 'suggested', 'confirmed', 'sent', 'skipped']
    .includes(item.status as AnalyticsCommentStatus)
    ? item.status as AnalyticsCommentStatus
    : (typeof item.replySuggestion === 'string' && item.replySuggestion.trim() ? 'suggested' : 'pending')
  return {
    id,
    platform: normalizePlatform(item.platform),
    packageId: typeof item.packageId === 'string' && item.packageId ? item.packageId : undefined,
    contentId: typeof item.contentId === 'string' && item.contentId ? item.contentId : undefined,
    author,
    text,
    replySuggestion: typeof item.replySuggestion === 'string' && item.replySuggestion.trim()
      ? item.replySuggestion.trim()
      : undefined,
    externalCommentId: typeof item.externalCommentId === 'string' && item.externalCommentId.trim()
      ? item.externalCommentId.trim()
      : undefined,
    status,
    confirmedReply: typeof item.confirmedReply === 'string' && item.confirmedReply.trim()
      ? item.confirmedReply.trim()
      : undefined,
    confirmedAt: isValidDate(item.confirmedAt) ? String(item.confirmedAt) : undefined,
    sentAt: isValidDate(item.sentAt) ? String(item.sentAt) : undefined,
    createdAt: isValidDate(item.createdAt) ? String(item.createdAt) : new Date().toISOString()
  }
}

function normalizeAccount(raw: unknown, index: number): AnalyticsAccountStatus {
  const item = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>
  const accountName = String(item.accountName ?? item.name ?? '').trim()
  if (!accountName) throw new Error(`第 ${index + 1} 条账号状态缺少 accountName`)
  const used = Math.max(0, Math.round(Number(item.publishQuotaUsed ?? 0)))
  const limit = Math.max(0, Math.round(Number(item.publishQuotaLimit ?? 0)))
  return {
    platform: normalizePlatform(item.platform),
    accountName,
    loginValid: item.loginValid === true,
    loginCheckedAt: isValidDate(item.loginCheckedAt) ? String(item.loginCheckedAt) : new Date().toISOString(),
    publishQuotaUsed: used,
    publishQuotaLimit: limit,
    qualificationName: typeof item.qualificationName === 'string' && item.qualificationName.trim()
      ? item.qualificationName.trim()
      : undefined,
    qualificationExpiresAt: isValidDate(item.qualificationExpiresAt) ? String(item.qualificationExpiresAt) : undefined,
    message: typeof item.message === 'string' && item.message.trim() ? item.message.trim() : undefined,
    updatedAt: isValidDate(item.updatedAt) ? String(item.updatedAt) : new Date().toISOString()
  }
}

function persist(): void {
  fs.mkdirSync(getAnalyticsDir(), { recursive: true })
  const current = store ?? { metrics: [], comments: [], accounts: [] }
  const files: Array<[string, unknown]> = [
    [getMetricsFile(), current.metrics],
    [getCommentsFile(), current.comments],
    [getAccountsFile(), current.accounts]
  ]
  for (const [file, data] of files) {
    const temp = `${file}.tmp-${process.pid}-${Date.now()}`
    fs.writeFileSync(temp, JSON.stringify(data, null, 2))
    fs.renameSync(temp, file)
  }
}

function readList<T>(file: string, normalize: (item: unknown, index: number) => T): T[] {
  if (!fs.existsSync(file)) return []
  try {
    const raw = JSON.parse(fs.readFileSync(file, 'utf-8'))
    if (!Array.isArray(raw)) return []
    return raw.map((item, index) => normalize(item, index))
  } catch (error) {
    const backup = `${file}.corrupt-${new Date().toISOString().replace(/[:.]/g, '-')}`
    fs.renameSync(file, backup)
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`业务数据损坏，已备份到 ${backup}：${message}`)
  }
}

function load(): AnalyticsStore {
  if (store) return store
  store = {
    metrics: readList(getMetricsFile(), normalizeRecord),
    comments: readList(getCommentsFile(), normalizeComment),
    accounts: readList(getAccountsFile(), normalizeAccount)
  }
  return store
}

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): { list: T[]; changed: boolean } {
  const map = new Map(current.map((item) => [item.id, item]))
  let changed = false
  for (const item of incoming) {
    const before = JSON.stringify(map.get(item.id) ?? null)
    const after = JSON.stringify(item)
    if (before !== after) changed = true
    map.set(item.id, item)
  }
  return { list: [...map.values()], changed }
}

export function importAnalyticsSnapshot(snapshot: AnalyticsSnapshot): AnalyticsOverview {
  const current = load()
  const metrics = (snapshot.metrics ?? []).map(normalizeRecord)
  const comments = (snapshot.comments ?? []).map(normalizeComment)
  const accounts = (snapshot.accounts ?? []).map(normalizeAccount)

  const mergedMetrics = mergeById(current.metrics, metrics)
  const mergedComments = mergeById(current.comments, comments)
  const accountMap = new Map(current.accounts.map((item) => [`${item.platform}:${item.accountName}`, item]))
  let accountsChanged = false
  for (const item of accounts) {
    const key = `${item.platform}:${item.accountName}`
    const before = JSON.stringify(accountMap.get(key) ?? null)
    const after = JSON.stringify(item)
    if (before !== after) accountsChanged = true
    accountMap.set(key, item)
  }
  const mergedAccountList = [...accountMap.values()]
  const mergedAccounts = { list: mergedAccountList, changed: accountsChanged }
  current.metrics = mergedMetrics.list
  current.comments = mergedComments.list
  current.accounts = mergedAccounts.list
  if (mergedMetrics.changed || mergedComments.changed || mergedAccounts.changed) persist()
  return getAnalyticsOverview()
}

export function getAnalyticsOverview(): AnalyticsOverview {
  const current = load()
  const byId = (a: { createdAt?: string; capturedAt?: string }, b: { createdAt?: string; capturedAt?: string }): number =>
    (b.capturedAt ?? b.createdAt ?? '').localeCompare(a.capturedAt ?? a.createdAt ?? '')

  const metrics: AnalyticsRecord[] = clone(current.metrics).sort(byId)
  const comments: AnalyticsComment[] = clone(current.comments).sort(byId)
  const accounts: AnalyticsAccountStatus[] = clone(current.accounts)
    .sort((a, b) => a.platform.localeCompare(b.platform) || a.accountName.localeCompare(b.accountName))

  const total = metrics.reduce((sum, record) => {
    for (const key of Object.keys(emptyMetrics) as Array<keyof AnalyticsMetrics>) {
      sum[key] += record.metrics[key]
    }
    return sum
  }, { ...emptyMetrics })

  const byPlatformTemplate = PLATFORMS.reduce((acc, platform) => {
    acc[platform] = { ...emptyMetrics, posts: 0 }
    return acc
  }, {} as AnalyticsSummary['byPlatform'])
  for (const record of metrics) {
    const target = byPlatformTemplate[record.platform]
    for (const key of Object.keys(emptyMetrics) as Array<keyof AnalyticsMetrics>) {
      target[key] += record.metrics[key]
    }
    target.posts += 1
  }

  const summary: AnalyticsSummary = {
    metrics: total,
    posts: metrics.length,
    byPlatform: byPlatformTemplate,
    comments: {
      total: comments.length,
      pending: comments.filter((item) => item.status === 'pending').length,
      suggested: comments.filter((item) => item.status === 'suggested').length,
      confirmed: comments.filter((item) => item.status === 'confirmed').length,
      sent: comments.filter((item) => item.status === 'sent').length
    },
    accounts: {
      total: accounts.length,
      loginInvalid: accounts.filter((item) => !item.loginValid).length,
      quotaExhausted: accounts.filter((item) => item.publishQuotaLimit > 0 && item.publishQuotaUsed >= item.publishQuotaLimit).length,
      qualificationExpiring: accounts.filter((item) => {
        if (!item.qualificationExpiresAt) return false
        const expireAt = new Date(item.qualificationExpiresAt).getTime()
        const now = Date.now()
        return expireAt >= now && expireAt - now <= 30 * 24 * 60 * 60 * 1000
      }).length
    }
  }

  const info: AnalyticsWorkspaceInfo = {
    workspace: getWorkspace(),
    metricsFile: getMetricsFile(),
    commentsFile: getCommentsFile(),
    accountsFile: getAccountsFile(),
    records: current.metrics.length,
    comments: current.comments.length,
    accounts: current.accounts.length
  }
  return { info, records: metrics, comments, accounts, summary }
}

export function suggestCommentReply(commentId: string, reply: string): AnalyticsComment {
  const current = load()
  const comment = current.comments.find((item) => item.id === commentId)
  if (!comment) throw new Error(`评论不存在：${commentId}`)
  if (comment.status === 'sent') throw new Error('已发送评论不可修改建议')
  const cleanReply = reply.trim()
  if (!cleanReply) throw new Error('回复建议不能为空')
  comment.replySuggestion = cleanReply
  if (comment.status === 'pending') comment.status = 'suggested'
  persist()
  return clone(comment)
}

export function confirmCommentReply(commentId: string, reply?: string): AnalyticsComment {
  const current = load()
  const comment = current.comments.find((item) => item.id === commentId)
  if (!comment) throw new Error(`评论不存在：${commentId}`)
  if (comment.status === 'sent') throw new Error('评论已发送')
  const cleanReply = (reply ?? comment.replySuggestion ?? '').trim()
  if (!cleanReply) throw new Error('请先填写回复并人工确认')
  comment.confirmedReply = cleanReply
  comment.status = 'confirmed'
  comment.confirmedAt = new Date().toISOString()
  persist()
  return clone(comment)
}

export function skipComment(commentId: string): AnalyticsComment {
  const current = load()
  const comment = current.comments.find((item) => item.id === commentId)
  if (!comment) throw new Error(`评论不存在：${commentId}`)
  if (comment.status === 'sent') throw new Error('评论已发送，不能跳过')
  comment.status = 'skipped'
  persist()
  return clone(comment)
}

export async function sendCommentReply(commentId: string): Promise<AnalyticsComment> {
  const current = load()
  const comment = current.comments.find((item) => item.id === commentId)
  if (!comment) throw new Error(`评论不存在：${commentId}`)
  if (comment.status !== 'confirmed' || !comment.confirmedReply?.trim()) {
    throw new Error('评论必须先人工确认后才能发送')
  }

  const sender = commentSenders.get(comment.platform)
  if (!sender) throw new Error(`${comment.platform} 评论回复发送适配器未接入`)

  const reply = comment.confirmedReply
  await sender.send({ comment: clone(comment), reply })
  comment.status = 'sent'
  comment.sentAt = new Date().toISOString()
  persist()
  return clone(comment)
}

export async function collectBrowserAnalyticsRecord(recordId: string): Promise<AnalyticsOverview> {
  const current = load()
  const record = current.metrics.find((item) => item.id === recordId)
  if (!record) throw new Error(`表现数据不存在：${recordId}`)
  if (record.platform === 'fuwuhao') {
    throw new Error('服务号实时表现数据采集未实现')
  }

  const externalContentId = record.externalContentId?.trim()
  if (!externalContentId) {
    throw new Error(`${record.platform} 表现数据缺少 externalContentId，不能通过浏览器采集`)
  }

  const collector = await import('./adapters/browser')
  const collected = await collector.collectBrowserAnalyticsMetrics(record.platform, {
    id: record.id,
    contentUrl: record.contentUrl,
    externalContentId
  })
  if (Object.keys(collected).length === 0) {
    throw new Error(`${record.platform} 浏览器采集没有读取到表现指标`)
  }

  record.metrics = { ...record.metrics, ...collected }
  record.source = 'browser_rpa'
  record.capturedAt = new Date().toISOString()
  persist()
  return getAnalyticsOverview()
}

export async function collectServiceAccountComments(recordId: string): Promise<AnalyticsOverview> {
  const current = load()
  const record = current.metrics.find((item) => item.id === recordId)
  if (!record) throw new Error(`表现数据不存在：${recordId}`)
  if (record.platform !== 'fuwuhao') {
    throw new Error('只有服务号记录可以使用官方 API 采集评论')
  }

  const msgDataId = record.externalContentId?.trim()
  if (!msgDataId) {
    throw new Error('服务号表现数据缺少 externalContentId，不能采集评论')
  }

  const collector = await import('../publish/adapters/wechat')
  const incoming = await collector.collectWeChatServiceAccountComments(msgDataId)
  if (incoming.length === 0) return getAnalyticsOverview()

  const comments: AnalyticsComment[] = incoming.map((item) => ({
    id: `fuwuhao:${item.contentId}:${item.externalCommentId}`,
    platform: 'fuwuhao',
    contentId: item.contentId,
    author: item.author,
    text: item.text,
    externalCommentId: item.externalCommentId,
    status: 'pending',
    createdAt: item.createdAt
  }))
  importAnalyticsSnapshot({ comments })
  return getAnalyticsOverview()
}

export async function collectServiceAccountMetrics(recordId: string): Promise<AnalyticsOverview> {
  const current = load()
  const record = current.metrics.find((item) => item.id === recordId)
  if (!record) throw new Error(`表现数据不存在：${recordId}`)
  if (record.platform !== 'fuwuhao') {
    throw new Error('只有服务号记录可以使用官方 API 采集表现数据')
  }

  const msgDataId = record.externalContentId?.trim()
  if (!msgDataId) {
    throw new Error('服务号表现数据缺少 externalContentId，不能采集表现数据')
  }

  const collector = await import('../publish/adapters/wechat')
  const collected = await collector.collectWeChatServiceAccountMetrics(msgDataId, record.publishedAt)
  record.metrics = { ...record.metrics, ...collected }
  record.source = 'platform_api'
  record.capturedAt = new Date().toISOString()
  persist()
  return getAnalyticsOverview()
}

export function exportAnalyticsSnapshot(): AnalyticsSnapshot {
  const current = load()
  return {
    metrics: clone(current.metrics),
    comments: clone(current.comments),
    accounts: clone(current.accounts)
  }
}

export function resetAnalyticsStoreForTests(): void {
  commentSenders.clear()

  store = null
}
