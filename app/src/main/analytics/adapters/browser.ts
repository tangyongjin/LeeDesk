import fs from 'node:fs'
import path from 'node:path'
import type { Page } from 'playwright'
import type { AnalyticsMetrics, WbPlatform } from '../../../shared/types'
import { openRpaPage } from '../../publish/adapters/rpa'

export type BrowserAnalyticsPlatform = Exclude<WbPlatform, 'fuwuhao'>
export type BrowserAnalyticsMetric = keyof AnalyticsMetrics

export interface BrowserAnalyticsPlatformConfig {
  contentUrlTemplate: string
  successSelector: string
  mode?: 'douyin-manage' | 'xiaohongshu-manage' | 'shipinhao-manage'
  selectors?: Partial<Record<BrowserAnalyticsMetric, string>>
}

interface DouyinWorkStatistics {
  play_count?: unknown
  digg_count?: unknown
  comment_count?: unknown
  forward_count?: unknown
  collect_count?: unknown
}

interface DouyinReactFiber {
  key?: unknown
  return?: unknown
  memoizedProps?: { data?: unknown; item?: unknown }
}

interface XiaohongshuWorkStatistics {
  views: string
  comments: string
  likes: string
  saves: string
  shares: string
}

interface XiaohongshuStatNode {
  querySelector(selector: string): { textContent?: string | null } | null
  textContent?: string | null
}

interface XiaohongshuCardNode {
  getAttribute(name: string): string | null
  querySelectorAll(selector: string): Iterable<XiaohongshuStatNode>
}

interface ShipinhaoWorkStatistics {
  readCount: string
  likeCount: string
  commentCount: string
  forwardCount: string
  favCount: string
}

interface ShipinhaoVueNode {
  __vue__?: {
    $props?: {
      post?: {
        objectId?: unknown
        readCount?: unknown
        likeCount?: unknown
        commentCount?: unknown
        forwardCount?: unknown
        favCount?: unknown
      }
    }
  }
}

type BrowserAnalyticsConfig = Partial<Record<BrowserAnalyticsPlatform, BrowserAnalyticsPlatformConfig>>

const METRIC_KEYS: BrowserAnalyticsMetric[] = [
  'views', 'likes', 'comments', 'shares', 'saves', 'clicks', 'conversions', 'revenue'
]

function getWorkspace(): string {
  return process.env['WB_ROOT']
    ?? process.env['LEEDesk_WORKSPACE']
    ?? path.join(process.cwd(), 'workbench')
}

export function getAnalyticsRpaConfigPath(): string {
  return path.join(getWorkspace(), 'config', 'analytics-rpa.json')
}

export function readBrowserAnalyticsConfig(
  platform: BrowserAnalyticsPlatform
): BrowserAnalyticsPlatformConfig {
  const configPath = getAnalyticsRpaConfigPath()
  if (!fs.existsSync(configPath)) {
    throw new Error('浏览器表现数据采集未配置：workbench/config/analytics-rpa.json 不存在')
  }

  let parsed: BrowserAnalyticsConfig
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as BrowserAnalyticsConfig
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`浏览器表现数据配置损坏：workbench/config/analytics-rpa.json：${message}`)
  }

  const config = parsed[platform]
  if (!config) throw new Error(`浏览器表现数据配置缺少 ${platform} 平台`)
  if (!config.contentUrlTemplate?.trim()) {
    throw new Error(`浏览器表现数据配置缺少 ${platform}.contentUrlTemplate`)
  }
  if (!config.successSelector?.trim()) {
    throw new Error(`浏览器表现数据配置缺少 ${platform}.successSelector`)
  }
  const mode = config.mode === 'douyin-manage' || config.mode === 'xiaohongshu-manage' || config.mode === 'shipinhao-manage'
    ? config.mode
    : undefined
  if (config.mode && !mode) {
    throw new Error(`不支持的浏览器表现数据采集模式：${String(config.mode)}`)
  }
  if (!mode) {
    if (!config.selectors || typeof config.selectors !== 'object') {
      throw new Error(`浏览器表现数据配置缺少 ${platform}.selectors`)
    }
    const selectors = Object.fromEntries(
      METRIC_KEYS.filter((key) => config.selectors?.[key]?.trim())
        .map((key) => [key, config.selectors?.[key]?.trim()])
    ) as Partial<Record<BrowserAnalyticsMetric, string>>
    if (Object.keys(selectors).length === 0) {
      throw new Error(`浏览器表现数据配置至少需要一个 ${platform}.selectors 指标选择器`)
    }
    return {
      contentUrlTemplate: config.contentUrlTemplate.trim(),
      successSelector: config.successSelector.trim(),
      selectors
    }
  }

  return {
    contentUrlTemplate: config.contentUrlTemplate.trim(),
    successSelector: config.successSelector.trim(),
    mode
  }
}

export function parseBrowserMetric(raw: string | null): number | null {
  if (raw === null || raw === undefined) return null
  const match = raw.replace(/\s/g, '').match(/([\d,]+(?:\.\d+)?)([万亿])?/)
  if (!match) return null
  const value = Number(match[1].replaceAll(',', ''))
  if (!Number.isFinite(value) || value < 0) return null
  if (match[2] === '万') return Math.round(value * 10_000)
  if (match[2] === '亿') return Math.round(value * 100_000_000)
  return value
}

export function buildAnalyticsPageUrl(
  config: BrowserAnalyticsPlatformConfig,
  input: { id: string; contentUrl?: string; externalContentId?: string }
): string {
  return config.contentUrlTemplate
    .replaceAll('{externalContentId}', encodeURIComponent(input.externalContentId ?? ''))
    .replaceAll('{contentUrl}', encodeURIComponent(input.contentUrl ?? ''))
    .replaceAll('{id}', encodeURIComponent(input.id))
}

async function collectDouyinManageMetrics(
  page: Page,
  externalContentId: string
): Promise<Partial<AnalyticsMetrics>> {
  const statistics = await page.evaluate<DouyinWorkStatistics | null, string>((targetId) => {
    const owner = globalThis as unknown as {
      document?: { querySelectorAll(selector: 'article'): Iterable<Record<string, unknown>> }
    }
    if (!owner.document) return null
    for (const node of owner.document.querySelectorAll('article')) {
      const fiberKey = Object.keys(node).find((key) => key.startsWith('__reactFiber$'))
      if (!fiberKey) continue
      let fiber = (node as unknown as Record<string, unknown>)[fiberKey] as DouyinReactFiber
      for (let depth = 0; fiber && depth < 20; depth += 1) {
        if (String(fiber.key ?? '') === targetId) {
          const props = fiber.memoizedProps ?? {}
          const source = (props.data ?? props.item) as { statistics?: DouyinWorkStatistics } | undefined
          const stats = source?.statistics
          if (!stats) return null
          const pick = (key: keyof DouyinWorkStatistics): string =>
            stats[key] === null || stats[key] === undefined ? '' : String(stats[key])
          return {
            play_count: pick('play_count'),
            digg_count: pick('digg_count'),
            comment_count: pick('comment_count'),
            forward_count: pick('forward_count'),
            collect_count: pick('collect_count')
          }
        }
        fiber = fiber.return as DouyinReactFiber
      }
    }
    return null
  }, externalContentId)

  if (!statistics) {
    throw new Error(`找不到抖音作品：${externalContentId}`)
  }

  const mappings: Array<[BrowserAnalyticsMetric, keyof DouyinWorkStatistics]> = [
    ['views', 'play_count'],
    ['likes', 'digg_count'],
    ['comments', 'comment_count'],
    ['shares', 'forward_count'],
    ['saves', 'collect_count']
  ]
  const result: Partial<AnalyticsMetrics> = {}
  for (const [metric, field] of mappings) {
    const value = parseBrowserMetric(String(statistics[field] ?? ''))
    if (value === null) {
      throw new Error(`无法读取抖音作品 ${externalContentId} 的${metric}数值`)
    }
    result[metric] = value
  }
  return result
}

async function collectXiaohongshuManageMetrics(
  page: Page,
  externalContentId: string
): Promise<Partial<AnalyticsMetrics>> {
  const statistics = await page.evaluate<XiaohongshuWorkStatistics | null, string>((targetId) => {
    const owner = globalThis as unknown as {
      document?: { querySelectorAll(selector: '.note-card'): Iterable<XiaohongshuCardNode> }
    }
    if (!owner.document) return null
    for (const node of owner.document.querySelectorAll('.note-card')) {
      const raw = node.getAttribute('data-impression')
      if (!raw) continue
      try {
        const parsed = JSON.parse(raw) as {
          noteTarget?: { value?: { noteId?: unknown } }
        }
        const noteId = parsed?.noteTarget?.value?.noteId
        if (String(noteId ?? '') !== targetId) continue

        const values = [...node.querySelectorAll('.note-card__stat')]
          .slice(0, 5)
          .map((item) => item.querySelector('span')?.textContent?.trim() ?? item.textContent?.trim() ?? '')
        if (values.length < 5 || values.some((value) => !value)) return null
        return {
          views: values[0] ?? '',
          comments: values[1] ?? '',
          likes: values[2] ?? '',
          saves: values[3] ?? '',
          shares: values[4] ?? ''
        }
      } catch {
        continue
      }
    }
    return null
  }, externalContentId)

  if (!statistics) {
    throw new Error(`找不到小红书笔记：${externalContentId}`)
  }

  const mappings: Array<[BrowserAnalyticsMetric, keyof XiaohongshuWorkStatistics]> = [
    ['views', 'views'],
    ['comments', 'comments'],
    ['likes', 'likes'],
    ['saves', 'saves'],
    ['shares', 'shares']
  ]
  const result: Partial<AnalyticsMetrics> = {}
  for (const [metric, field] of mappings) {
    const value = parseBrowserMetric(statistics[field])
    if (value === null) {
      throw new Error(`无法读取小红书笔记 ${externalContentId} 的${metric}数值`)
    }
    result[metric] = value
  }
  return result
}

async function collectShipinhaoManageMetrics(
  page: Page,
  externalContentId: string
): Promise<Partial<AnalyticsMetrics>> {
  let frame = page.frames().find((item) => item.name() === 'postCard')
  if (!frame) {
    await page.click('a.finder-ui-desktop-menu__sub__link:has-text("内容管理")', {
      timeout: 10_000
    })
    await page.waitForFunction(
      () => {
        const owner = globalThis as unknown as {
          document?: { querySelector(selector: string): { name?: string } | null }
        }
        return Boolean(owner.document?.querySelector('iframe[name="postCard"]'))
      },
      undefined,
      { timeout: 30_000, polling: 1_000 }
    )
    frame = page.frames().find((item) => item.name() === 'postCard')
  }
  if (!frame) {
    throw new Error('找不到视频号内容卡片 iframe')
  }
  try {
    await frame.waitForSelector('.post-feed-item', { state: 'attached', timeout: 15_000 })
  } catch (error) {
    const cardExists = await frame
      .evaluate(() => {
        const owner = globalThis as unknown as {
          document?: { querySelector(selector: string): unknown }
        }
        return Boolean(owner.document?.querySelector('.post-feed-item'))
      })
      .catch(() => 0)
    if (!cardExists) throw error
  }

  const statistics = await frame.evaluate<ShipinhaoWorkStatistics | null, string>((targetId) => {
    const owner = globalThis as unknown as {
      document?: { querySelectorAll(selector: '.post-feed-item'): Iterable<ShipinhaoVueNode> }
    }
    if (!owner.document) return null
    for (const node of owner.document.querySelectorAll('.post-feed-item')) {
      const post = node.__vue__?.$props?.post
      if (!post || String(post.objectId ?? '') !== targetId) continue
      const pick = (value: unknown): string =>
        value === null || value === undefined ? '' : String(value)
      return {
        readCount: pick(post.readCount),
        likeCount: pick(post.likeCount),
        commentCount: pick(post.commentCount),
        forwardCount: pick(post.forwardCount),
        favCount: pick(post.favCount)
      }
    }
    return null
  }, externalContentId)

  if (!statistics) {
    throw new Error(`找不到视频号作品：${externalContentId}`)
  }

  const mappings: Array<[BrowserAnalyticsMetric, keyof ShipinhaoWorkStatistics]> = [
    ['views', 'readCount'],
    ['likes', 'likeCount'],
    ['comments', 'commentCount'],
    ['shares', 'forwardCount'],
    ['saves', 'favCount']
  ]
  const result: Partial<AnalyticsMetrics> = {}
  for (const [metric, field] of mappings) {
    const value = parseBrowserMetric(statistics[field])
    if (value === null) {
      throw new Error(`无法读取视频号作品 ${externalContentId} 的${metric}数值`)
    }
    result[metric] = value
  }
  return result
}

export async function collectBrowserAnalyticsMetrics(
  platform: BrowserAnalyticsPlatform,
  input: { id: string; contentUrl?: string; externalContentId?: string }
): Promise<Partial<AnalyticsMetrics>> {
  const config = readBrowserAnalyticsConfig(platform)
  const url = buildAnalyticsPageUrl(config, input)
  const page: Page = await openRpaPage(platform, url)
  try {
    await page.waitForSelector(config.successSelector, {
      state: 'visible',
      timeout: 30_000
    })

    if (config.mode === 'douyin-manage') {
      const externalContentId = input.externalContentId?.trim()
      if (!externalContentId) {
        throw new Error('douyin-manage 模式缺少 externalContentId')
      }
      return await collectDouyinManageMetrics(page, externalContentId)
    }

    if (config.mode === 'xiaohongshu-manage') {
      const externalContentId = input.externalContentId?.trim()
      if (!externalContentId) {
        throw new Error('xiaohongshu-manage 模式缺少 externalContentId')
      }
      return await collectXiaohongshuManageMetrics(page, externalContentId)
    }

    if (config.mode === 'shipinhao-manage') {
      const externalContentId = input.externalContentId?.trim()
      if (!externalContentId) {
        throw new Error('shipinhao-manage 模式缺少 externalContentId')
      }
      return await collectShipinhaoManageMetrics(page, externalContentId)
    }

    const result: Partial<AnalyticsMetrics> = {}
    for (const key of METRIC_KEYS) {
      const selector = config.selectors?.[key]
      if (!selector) continue
      await page.waitForSelector(selector, { state: 'visible', timeout: 30_000 })
      const raw = await page.textContent(selector, { timeout: 30_000 })
      const value = parseBrowserMetric(raw)
      if (value === null) {
        throw new Error(`无法读取${key}数值：${selector}`)
      }
      result[key] = key === 'revenue' ? Math.round(value * 100) / 100 : value
    }
    return result
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${platform} 浏览器表现数据采集失败：${message}`)
  } finally {
    try {
      await page.close()
    } catch {
      // 页签可能已被用户或平台关闭；不影响采集结果。
    }
  }
}
