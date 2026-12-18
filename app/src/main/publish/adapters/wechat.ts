import fs from 'node:fs'
import path from 'node:path'
import { deflateSync } from 'node:zlib'
import type { AnalyticsMetrics } from '../../../shared/types'
import type { CommentSender } from '../../analytics'
import type { PublishAdapter, PublishAdapterInput, PublishAdapterResult } from '../index'

interface WeChatConfig {
  appId: string
  appSecret: string
  apiBase: string
}

interface WeChatResponse {
  errcode?: number
  errmsg?: string
  access_token?: string
  expires_in?: number
  media_id?: string
  publish_id?: string
  url?: string
  [key: string]: unknown
}

interface WeChatCommentItem {
  user_comment_id?: number | string
  comment_content?: string
  content?: string
  comment_time?: number
  nickname?: string
  openid?: string
  comment?: {
    user_comment_id?: number | string
    comment_content?: string
    content?: string
    comment_time?: number
    nickname?: string
    openid?: string
  }
}

interface WeChatCommentListResponse extends WeChatResponse {
  comment?: WeChatCommentItem[]
  comments?: WeChatCommentItem[]
  list?: WeChatCommentItem[]
}

export interface WeChatServiceAccountComment {
  contentId: string
  externalCommentId: string
  author: string
  text: string
  createdAt: string
}

interface WeChatArticleDataDetail extends Record<string, unknown> {
  stat_date?: string
  read_user?: number | string
  share_user?: number | string
  like_user?: number | string
  comment_count?: number | string
  collection_user?: number | string
  redirect_ori_page_user?: number | string
}

interface WeChatArticleDataItem extends Record<string, unknown> {
  msgid?: string | number
  msg_data_id?: string | number
  detail_list?: WeChatArticleDataDetail[]
}

interface WeChatArticleDataResponse extends WeChatResponse {
  list?: WeChatArticleDataItem[]
}

let tokenCache: { token: string; expiresAt: number } | null = null

export function resetWeChatTokenCacheForTests(): void {
  tokenCache = null
}

export function getWeChatConfig(): WeChatConfig | null {
  const workspace = process.env['WB_ROOT']
  const candidates: Array<() => string | undefined> = [
    () => process.env['WECHAT_APP_ID'],
    () => {
      if (!workspace) return undefined
      const configPath = path.join(workspace, 'config', 'service-account.json')
      if (!fs.existsSync(configPath)) return undefined
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
          appId?: string
          appSecret?: string
          apiBase?: string
        }
        return config.appId
      } catch {
        return undefined
      }
    }
  ]
  const secretCandidates: Array<() => string | undefined> = [
    () => process.env['WECHAT_APP_SECRET'],
    () => {
      if (!workspace) return undefined
      const configPath = path.join(workspace, 'config', 'service-account.json')
      if (!fs.existsSync(configPath)) return undefined
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
          appId?: string
          appSecret?: string
          apiBase?: string
        }
        return config.appSecret
      } catch {
        return undefined
      }
    }
  ]
  const apiBaseCandidates: Array<() => string | undefined> = [
    () => process.env['WECHAT_API_BASE'],
    () => {
      if (!workspace) return undefined
      const configPath = path.join(workspace, 'config', 'service-account.json')
      if (!fs.existsSync(configPath)) return undefined
      try {
        const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
          apiBase?: string
        }
        return config.apiBase
      } catch {
        return undefined
      }
    }
  ]

  const appId = candidates.map((read) => read()).find((value): value is string => Boolean(value?.trim()))
  const appSecret = secretCandidates.map((read) => read()).find((value): value is string => Boolean(value?.trim()))
  if (!appId || !appSecret) return null
  const apiBase = apiBaseCandidates.map((read) => read()).find((value): value is string => Boolean(value?.trim())) ?? 'https://api.weixin.qq.com'
  return { appId: appId.trim(), appSecret: appSecret.trim(), apiBase: apiBase.replace(/\/$/, '') }
}

async function readJson(response: Response): Promise<WeChatResponse> {
  const body = await response.json().catch(() => ({})) as WeChatResponse
  return body
}

function assertWeChat(body: WeChatResponse, action: string): WeChatResponse {
  if (body.errcode !== undefined && body.errcode !== 0) {
    throw new Error(`微信${action}失败：${body.errcode} ${body.errmsg ?? '未知错误'}`)
  }
  return body
}

async function fetchToken(config: WeChatConfig, forceRefresh = false): Promise<string> {
  const now = Date.now()
  if (!forceRefresh && tokenCache && tokenCache.expiresAt > now + 60_000) return tokenCache.token
  const url = new URL('/cgi-bin/token', config.apiBase)
  url.searchParams.set('grant_type', 'client_credential')
  url.searchParams.set('appid', config.appId)
  url.searchParams.set('secret', config.appSecret)
  const response = await fetch(url)
  const body = await readJson(response)
  assertWeChat(body, '获取 access token')
  if (!body.access_token || !body.expires_in) {
    throw new Error('微信 access token 返回为空')
  }
  tokenCache = {
    token: body.access_token,
    expiresAt: now + body.expires_in * 1000
  }
  return body.access_token
}

function pngCrc32(data: Buffer): number {
  let crc = 0xffffffff
  for (const byte of data) {
    crc ^= byte
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1))
    }
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typeBuffer = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(pngCrc32(Buffer.concat([typeBuffer, data])))
  return Buffer.concat([length, typeBuffer, data, crc])
}

// 微信文章草稿需要封面素材。这里生成一个 1200x630 的纯色 PNG，
// 后续如果任务目录里提供 cover.jpg / cover.jpeg / cover.png 则优先使用用户封面。
function writeFallbackCover(dirPath: string): string {
  const coverPath = path.join(dirPath, 'wechat-cover.png')
  if (fs.existsSync(coverPath)) return coverPath

  const width = 1200
  const height = 630
  const raw = Buffer.alloc(height * (width * 3 + 1))
  for (let y = 0; y < height; y += 1) {
    const rowStart = y * (width * 3 + 1)
    raw[rowStart] = 0
    for (let x = 0; x < width; x += 1) {
      const start = rowStart + 1 + x * 3
      raw[start] = 31
      raw[start + 1] = 41
      raw[start + 2] = 55
    }
  }
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8
  ihdr[9] = 2
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ])
  fs.writeFileSync(coverPath, png)
  return coverPath
}

function findCover(dirPath: string): string {
  for (const name of ['cover.png', 'cover.jpg', 'cover.jpeg']) {
    const candidate = path.join(dirPath, name)
    if (fs.existsSync(candidate)) return candidate
  }
  return writeFallbackCover(dirPath)
}

function mimeByPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase()
  if (['.jpg', '.jpeg'].includes(ext)) return 'image/jpeg'
  if (ext === '.png') return 'image/png'
  if (ext === '.mp4') return 'video/mp4'
  if (ext === '.mov') return 'video/quicktime'
  if (ext === '.mp3') return 'audio/mpeg'
  return 'application/octet-stream'
}

async function uploadMaterial(
  config: WeChatConfig,
  token: string,
  filePath: string,
  materialType: 'image' | 'video',
  description?: Record<string, unknown>
): Promise<string> {
  const url = new URL(`/cgi-bin/material/add_material`, config.apiBase)
  url.searchParams.set('access_token', token)
  url.searchParams.set('type', materialType)
  const form = new FormData()
  form.append('media', new Blob([fs.readFileSync(filePath)], { type: mimeByPath(filePath) }), path.basename(filePath))
  if (description) form.append('description', JSON.stringify(description))
  const response = await fetch(url, { method: 'POST', body: form })
  const body = await readJson(response)
  assertWeChat(body, `上传${materialType === 'image' ? '封面' : '视频'}`)
  if (!body.media_id) throw new Error(`微信${materialType === 'image' ? '封面' : '视频'} media_id 返回为空`)
  return body.media_id
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

export interface WeChatConnectivityResult {
  apiBase: string
  tokenExpiresAt: string
}

export async function checkWeChatServiceAccountConnectivity(): Promise<WeChatConnectivityResult> {
  const config = getWeChatConfig()
  if (!config) {
    throw new Error('服务号未配置，请先在 workbench/config/service-account.json 设置 appId 与 appSecret')
  }

  const token = await fetchToken(config, true)
  if (!token) throw new Error('微信 access token 返回为空')
  return {
    apiBase: config.apiBase,
    tokenExpiresAt: new Date(tokenCache?.expiresAt ?? Date.now()).toISOString()
  }
}

export function createWeChatServiceAdapter(): PublishAdapter {
  return {
    async publish(input: PublishAdapterInput): Promise<PublishAdapterResult> {
      const config = getWeChatConfig()
      if (!config) {
        throw new Error('服务号未配置，请先在 workbench/config/service-account.json 设置 appId 与 appSecret')
      }

      const mediaPath = input.package.mediaPath
      if (!fs.existsSync(mediaPath)) {
        throw new Error(`服务号成片文件不存在：${mediaPath}`)
      }

      const copy = input.package.copy.fuwuhao
      const title = copy.title.trim() || input.package.name
      const digest = copy.body.trim().slice(0, 120)
      const token = await fetchToken(config)
      const coverPath = findCover(input.package.dir)
      const thumbMediaId = await uploadMaterial(config, token, coverPath, 'image')
      const videoMediaId = await uploadMaterial(config, token, mediaPath, 'video', {
        title,
        introduction: digest || title
      })

      const content = [
        `<p>${escapeHtml(copy.body || title)}</p>`,
        `<p><strong>封面文字：</strong>${escapeHtml(copy.cover || '无')}</p>`,
        `<p><strong>话题标签：</strong>${escapeHtml(copy.tags || '无')}</p>`
      ].join('')

      const draftUrl = new URL('/cgi-bin/draft/add', config.apiBase)
      draftUrl.searchParams.set('access_token', token)
      const draftResponse = await fetch(draftUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          articles: [{
            title,
            author: 'LeeDesk',
            digest,
            content,
            content_source_url: '',
            thumb_media_id: thumbMediaId,
            need_open_comment: 0,
            only_fans_can_comment: 0
          }]
        })
      })
      const draft = assertWeChat(await readJson(draftResponse), '创建服务号草稿')
      if (!draft.media_id) throw new Error('服务号草稿 media_id 返回为空')

      const publishUrl = new URL('/cgi-bin/freepublish/submit', config.apiBase)
      publishUrl.searchParams.set('access_token', token)
      const publishResponse = await fetch(publishUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ media_id: draft.media_id })
      })
      const published = assertWeChat(await readJson(publishResponse), '提交服务号发布')
      return {
        url: published.url,
        message: published.publish_id
          ? `服务号发布任务已提交：${published.publish_id}`
          : '服务号发布任务已提交'
      }
    }
  }
}

export function createWeChatCommentSender(): CommentSender {
  return {
    async send(input) {
      const config = getWeChatConfig()
      if (!config) {
        throw new Error('服务号未配置，请先在 workbench/config/service-account.json 设置 appId 与 appSecret')
      }
      const commentId = input.comment.externalCommentId?.trim()
      if (!commentId) throw new Error('服务号评论缺少 externalCommentId，不能回复')

      const token = await fetchToken(config)
      const replyUrl = new URL('/cgi-bin/comment/reply/add', config.apiBase)
      replyUrl.searchParams.set('access_token', token)
      const response = await fetch(replyUrl, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          user_comment_id: commentId,
          content: input.reply
        })
      })
      assertWeChat(await readJson(response), '回复服务号评论')
      return { message: `服务号评论回复已提交：${commentId}` }
    }
  }
}

export async function collectWeChatServiceAccountComments(msgDataId: string): Promise<WeChatServiceAccountComment[]> {
  const contentId = msgDataId.trim()
  if (!contentId) throw new Error('服务号评论采集缺少文章 msg_data_id')

  const config = getWeChatConfig()
  if (!config) {
    throw new Error('服务号未配置，请先在 workbench/config/service-account.json 设置 appId 与 appSecret')
  }

  const token = await fetchToken(config)
  const listUrl = new URL('/cgi-bin/comment/list', config.apiBase)
  listUrl.searchParams.set('access_token', token)
  const response = await fetch(listUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      msg_data_id: contentId,
      begin: 0,
      count: 50,
      type: 0
    })
  })
  const body = await readJson(response) as WeChatCommentListResponse
  assertWeChat(body, '采集服务号评论')

  const items = body.comment ?? body.comments ?? body.list ?? []
  const comments: WeChatServiceAccountComment[] = []
  for (const item of items) {
    const detail = item.comment ?? item
    const externalCommentId = String(item.user_comment_id ?? detail.user_comment_id ?? '').trim()
    const text = String(detail.comment_content ?? item.comment_content ?? detail.content ?? item.content ?? '').trim()
    if (!externalCommentId || !text) continue

    const seconds = Number(detail.comment_time ?? item.comment_time ?? Math.floor(Date.now() / 1000))
    const createdAt = Number.isFinite(seconds) && seconds > 0
      ? new Date(seconds * 1000).toISOString()
      : new Date().toISOString()
    const author = String(detail.nickname ?? item.nickname ?? '').trim() || '微信用户'
    comments.push({
      contentId,
      externalCommentId,
      author,
      text,
      createdAt
    })
  }
  return comments
}

function weChatArticleDate(value: string | undefined): string {
  const date = value && !Number.isNaN(new Date(value).getTime()) ? new Date(value) : new Date()
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Shanghai',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date)
}

function weChatMetric(item: WeChatArticleDataItem, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = Number(item[key])
    if (Number.isFinite(value) && value >= 0) return Math.round(value)
  }
  return undefined
}

export async function collectWeChatServiceAccountMetrics(
  msgDataId: string,
  publishedAt?: string
): Promise<Partial<AnalyticsMetrics>> {
  const contentId = msgDataId.trim()
  if (!contentId) throw new Error('服务号表现采集缺少文章 msg_data_id')

  const config = getWeChatConfig()
  if (!config) {
    throw new Error('服务号未配置，请先在 workbench/config/service-account.json 设置 appId 与 appSecret')
  }

  const token = await fetchToken(config)
  const date = weChatArticleDate(publishedAt)
  const metricsUrl = new URL('/datacube/getarticletotaldetail', config.apiBase)
  metricsUrl.searchParams.set('access_token', token)
  const response = await fetch(metricsUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ begin_date: date, end_date: date })
  })
  const body = await readJson(response) as WeChatArticleDataResponse
  assertWeChat(body, '采集服务号表现数据')

  const items = body.list ?? []
  const item = items.find((candidate) => {
    const ids = [candidate.msgid, candidate.msg_data_id, String(candidate.msgid ?? '').split('_')[0]]
    return ids.some((id) => String(id ?? '').trim() === contentId)
  })
  const latestDetail = item?.detail_list?.[item.detail_list.length - 1]
  if (!latestDetail) throw new Error(`找不到服务号文章表现数据：${contentId}（${date}）`)

  const result: Partial<AnalyticsMetrics> = {}
  const views = weChatMetric(latestDetail, ['read_user'])
  const likes = weChatMetric(latestDetail, ['like_user'])
  const comments = weChatMetric(latestDetail, ['comment_count'])
  const shares = weChatMetric(latestDetail, ['share_user'])
  const saves = weChatMetric(latestDetail, ['collection_user'])
  const clicks = weChatMetric(latestDetail, ['redirect_ori_page_user'])
  if (views !== undefined) result.views = views
  if (likes !== undefined) result.likes = likes
  if (comments !== undefined) result.comments = comments
  if (shares !== undefined) result.shares = shares
  if (saves !== undefined) result.saves = saves
  if (clicks !== undefined) result.clicks = clicks
  if (Object.keys(result).length === 0) {
    throw new Error(`服务号文章没有可解析的表现指标：${contentId}`)
  }
  return result
}
