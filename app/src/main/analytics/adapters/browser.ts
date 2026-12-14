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
  selectors: Partial<Record<BrowserAnalyticsMetric, string>>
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
  if (!config.selectors || typeof config.selectors !== 'object') {
    throw new Error(`浏览器表现数据配置缺少 ${platform}.selectors`)
  }
  const selectors = Object.fromEntries(
    METRIC_KEYS.filter((key) => config.selectors?.[key]?.trim())
      .map((key) => [key, config.selectors[key]?.trim()])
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

    const result: Partial<AnalyticsMetrics> = {}
    for (const key of METRIC_KEYS) {
      const selector = config.selectors[key]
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
  }
}
