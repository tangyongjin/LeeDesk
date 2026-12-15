import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AnalyticsRecord, AnalyticsSnapshot } from '../src/shared/types'

const launchPersistentContext = vi.fn()
vi.mock('playwright', () => ({
  chromium: {
    launchPersistentContext: (...args: Parameters<typeof launchPersistentContext>) =>
      launchPersistentContext(...args)
  }
}))

let root = ''
let workspace = ''

function record(): AnalyticsRecord {
  const now = new Date('2026-12-14T00:00:00.000Z').toISOString()
  return {
    id: 'record-1',
    platform: 'douyin',
    contentTitle: '测试内容',
    contentUrl: 'https://platform.example/item/content-1',
    externalContentId: 'content-1',
    publishedAt: now,
    capturedAt: now,
    source: 'manual_import',
    metrics: {
      views: 1, likes: 2, comments: 3, shares: 4,
      saves: 5, clicks: 6, conversions: 7, revenue: 8
    }
  }
}

function createContext() {
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn(),
    waitForFunction: vi.fn(),
    textContent: vi.fn(),
    evaluate: vi.fn(),
    click: vi.fn(),
    frames: vi.fn(() => [] as unknown[]),
    close: vi.fn()
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    frames: vi.fn(() => [] as unknown[]),
    once: vi.fn(),
    close: vi.fn()
  }
  return { page, context }
}

function writeConfig(selectors: Record<string, string> = {
  views: '[data-test=views]',
  likes: '[data-test=likes]'
}): void {
  const config = {
    douyin: {
      contentUrlTemplate: 'https://platform.example/item/{externalContentId}',
      successSelector: '[data-test=ready]',
      selectors
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'analytics-rpa.json'), JSON.stringify(config))
}

function writeDouyinManageConfig(): void {
  const config = {
    douyin: {
      contentUrlTemplate: 'https://creator.douyin.com/creator-micro/content/manage',
      successSelector: '[class*=creator-work-card__metrics]',
      mode: 'douyin-manage'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'analytics-rpa.json'), JSON.stringify(config))
}

function writeXiaohongshuManageConfig(): void {
  const config = {
    xiaohongshu: {
      contentUrlTemplate: 'https://creator.xiaohongshu.com/new/note-manager',
      successSelector: '.note-card__row--stats',
      mode: 'xiaohongshu-manage'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'analytics-rpa.json'), JSON.stringify(config))
}

function writeShipinhaoManageConfig(): void {
  const config = {
    shipinhao: {
      contentUrlTemplate: 'https://channels.weixin.qq.com/platform',
      successSelector: 'a.finder-ui-desktop-menu__sub__link',
      mode: 'shipinhao-manage'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'analytics-rpa.json'), JSON.stringify(config))
}

async function importOne(transform: (data: AnalyticsRecord) => AnalyticsRecord = (data) => data): Promise<void> {
  const snapshot: AnalyticsSnapshot = { metrics: [transform(record())] }
  const { importAnalyticsSnapshot } = await import('../src/main/analytics')
  await importAnalyticsSnapshot(snapshot)
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-analytics-rpa-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  launchPersistentContext.mockReset()
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('未配置浏览器表现采集时不启动浏览器', async () => {
  await importOne()
  const { collectBrowserAnalyticsRecord } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('浏览器表现数据采集未配置')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('缺少平台内容 ID 时不启动浏览器', async () => {
  writeConfig()
  const data = record()
  data.externalContentId = undefined
  const { importAnalyticsSnapshot } = await import('../src/main/analytics')
  await importAnalyticsSnapshot({ metrics: [data] })
  const { collectBrowserAnalyticsRecord } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('douyin 表现数据缺少 externalContentId')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('浏览器采集成功后解析数字、逗号和中文单位并按 ID 合并', async () => {
  writeConfig({
    views: '[data-test=views]',
    likes: '[data-test=likes]',
    revenue: '[data-test=revenue]'
  })
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.textContent.mockImplementation(async (selector: string) => {
    if (selector === '[data-test=views]') return '1,234.5万'
    if (selector === '[data-test=likes]') return '3.2亿'
    if (selector === '[data-test=revenue]') return '¥1,234.567'
    return null
  })
  launchPersistentContext.mockResolvedValue(context)
  await importOne()
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  const overview = await collectBrowserAnalyticsRecord('record-1')

  expect(launchPersistentContext).toHaveBeenCalledWith(
    path.join(workspace, 'rpa-profiles', 'douyin'),
    expect.anything()
  )
  expect(page.goto).toHaveBeenCalledWith('https://platform.example/item/content-1', {
    waitUntil: 'domcontentloaded'
  })
  const updated = overview.records[0]
  expect(updated.id).toBe('record-1')
  expect(updated.source).toBe('browser_rpa')
  expect(updated.metrics.views).toBe(12_345_000)
  expect(updated.metrics.likes).toBe(320_000_000)
  expect(updated.metrics.revenue).toBe(1234.57)
  expect(updated.metrics.comments).toBe(3)
  expect(getAnalyticsOverview().info.records).toBe(1)
  expect(page.close).toHaveBeenCalledTimes(1)
})

test('抖音管理页模式按外部作品 ID 读取真实指标', async () => {
  writeDouyinManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.evaluate.mockResolvedValue({
    play_count: '1,234',
    digg_count: '56',
    comment_count: '7',
    forward_count: '8',
    collect_count: '9'
  })
  launchPersistentContext.mockResolvedValue(context)
  await importOne()
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  const overview = await collectBrowserAnalyticsRecord('record-1')

  expect(launchPersistentContext).toHaveBeenCalledWith(
    path.join(workspace, 'rpa-profiles', 'douyin'),
    expect.anything()
  )
  expect(page.goto).toHaveBeenCalledWith('https://creator.douyin.com/creator-micro/content/manage', {
    waitUntil: 'domcontentloaded'
  })
  expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), 'content-1')
  const updated = overview.records[0]
  expect(updated.source).toBe('browser_rpa')
  expect(updated.metrics.views).toBe(1234)
  expect(updated.metrics.likes).toBe(56)
  expect(updated.metrics.comments).toBe(7)
  expect(updated.metrics.shares).toBe(8)
  expect(updated.metrics.saves).toBe(9)
  expect(updated.metrics.clicks).toBe(6)
})

test('抖音管理页找不到作品时不更新业务数据', async () => {
  writeDouyinManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.evaluate.mockResolvedValue(null)
  launchPersistentContext.mockResolvedValue(context)
  await importOne()
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('douyin 浏览器表现数据采集失败：找不到抖音作品：content-1')
  const overview = getAnalyticsOverview()
  expect(overview.records[0].source).toBe('manual_import')
  expect(overview.records[0].metrics.views).toBe(1)
  expect(page.close).toHaveBeenCalledTimes(1)
})

test('小红书笔记管理页模式按外部笔记 ID 读取真实指标', async () => {
  writeXiaohongshuManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.evaluate.mockResolvedValue({
    views: '1,234',
    comments: '7',
    likes: '56',
    saves: '9',
    shares: '8'
  })
  launchPersistentContext.mockResolvedValue(context)
  await importOne((data) => {
    data.platform = 'xiaohongshu'
    data.externalContentId = 'note-1'
    return data
  })
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  const overview = await collectBrowserAnalyticsRecord('record-1')

  expect(launchPersistentContext).toHaveBeenCalledWith(
    path.join(workspace, 'rpa-profiles', 'xiaohongshu'),
    expect.anything()
  )
  expect(page.goto).toHaveBeenCalledWith('https://creator.xiaohongshu.com/new/note-manager', {
    waitUntil: 'domcontentloaded'
  })
  expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), 'note-1')
  const updated = overview.records[0]
  expect(updated.source).toBe('browser_rpa')
  expect(updated.metrics.views).toBe(1234)
  expect(updated.metrics.comments).toBe(7)
  expect(updated.metrics.likes).toBe(56)
  expect(updated.metrics.saves).toBe(9)
  expect(updated.metrics.shares).toBe(8)
  expect(updated.metrics.clicks).toBe(6)
})

test('小红书笔记管理页找不到笔记时不更新业务数据', async () => {
  writeXiaohongshuManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.evaluate.mockResolvedValue(null)
  launchPersistentContext.mockResolvedValue(context)
  await importOne((data) => {
    data.platform = 'xiaohongshu'
    data.externalContentId = 'note-1'
    return data
  })
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('xiaohongshu 浏览器表现数据采集失败：找不到小红书笔记：note-1')
  const overview = getAnalyticsOverview()
  expect(overview.records[0].source).toBe('manual_import')
  expect(overview.records[0].metrics.views).toBe(1)
})

test('视频号内容管理页按外部作品 ID 读取真实指标', async () => {
  writeShipinhaoManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.click.mockResolvedValue(undefined)
  const frame = {
    name: vi.fn(() => 'postCard'),
    waitForSelector: vi.fn(),
    waitForFunction: vi.fn(),
    evaluate: vi.fn().mockResolvedValue({
      readCount: '247',
      likeCount: '0',
      commentCount: '0',
      forwardCount: '1',
      favCount: '0'
    })
  }
  let menuOpened = false
  page.frames.mockImplementation(() => (menuOpened ? [frame] : []))
  page.click.mockImplementation(async () => {
    menuOpened = true
  })
  launchPersistentContext.mockResolvedValue(context)
  await importOne((data) => {
    data.platform = 'shipinhao'
    data.externalContentId = 'post-1'
    return data
  })
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  const overview = await collectBrowserAnalyticsRecord('record-1')

  expect(page.goto).toHaveBeenCalledWith('https://channels.weixin.qq.com/platform', {
    waitUntil: 'domcontentloaded'
  })
  expect(page.click).toHaveBeenCalledWith(
    'a.finder-ui-desktop-menu__sub__link:has-text("内容管理")',
    expect.anything()
  )
  expect(frame.waitForSelector).toHaveBeenCalledWith('.post-feed-item', expect.anything())
  expect(frame.evaluate).toHaveBeenCalledWith(expect.any(Function), 'post-1')
  const updated = overview.records[0]
  expect(updated.source).toBe('browser_rpa')
  expect(updated.metrics.views).toBe(247)
  expect(updated.metrics.likes).toBe(0)
  expect(updated.metrics.comments).toBe(0)
  expect(updated.metrics.shares).toBe(1)
  expect(updated.metrics.saves).toBe(0)
  expect(updated.metrics.clicks).toBe(6)
})

test('视频号内容管理页找不到作品时不更新业务数据', async () => {
  writeShipinhaoManageConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockResolvedValue(null)
  page.click.mockResolvedValue(undefined)
  const frame = {
    name: vi.fn(() => 'postCard'),
    waitForSelector: vi.fn(),
    waitForFunction: vi.fn(),
    evaluate: vi.fn().mockResolvedValue(null)
  }
  page.frames.mockReturnValue([frame])
  launchPersistentContext.mockResolvedValue(context)
  await importOne((data) => {
    data.platform = 'shipinhao'
    data.externalContentId = 'post-1'
    return data
  })
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('shipinhao 浏览器表现数据采集失败：找不到视频号作品：post-1')
  const overview = getAnalyticsOverview()
  expect(overview.records[0].source).toBe('manual_import')
  expect(overview.records[0].metrics.views).toBe(1)
})

test('成功确认选择器缺失时不更新业务数据', async () => {
  writeConfig()
  const { page, context } = createContext()
  page.waitForSelector.mockRejectedValue(new Error('success selector not found'))
  launchPersistentContext.mockResolvedValue(context)
  await importOne()
  const { collectBrowserAnalyticsRecord, getAnalyticsOverview } = await import('../src/main/analytics')

  await expect(collectBrowserAnalyticsRecord('record-1'))
    .rejects.toThrow('douyin 浏览器表现数据采集失败：success selector not found')
  const overview = getAnalyticsOverview()
  expect(overview.records[0].source).toBe('manual_import')
  expect(overview.records[0].metrics.views).toBe(1)
  expect(page.close).toHaveBeenCalledTimes(1)
})
