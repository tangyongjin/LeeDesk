import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { PublishPackage } from '../src/shared/types'

const launchPersistentContext = vi.fn()
vi.mock('playwright', () => ({
  chromium: {
    launchPersistentContext: (...args: Parameters<typeof launchPersistentContext>) =>
      launchPersistentContext(...args)
  }
}))

let root = ''
let workspace = ''

function makePackage(): PublishPackage {
  const dir = path.join(workspace, 'output', 'rpa-demo')
  fs.mkdirSync(dir, { recursive: true })
  const mediaPath = path.join(dir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  const copy = {
    douyin: { title: '抖音标题', body: '抖音正文', tags: '#抖音', cover: '' },
    xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '#小红书', cover: '' },
    shipinhao: { title: '视频号标题', body: '视频号正文', tags: '#视频号', cover: '' },
    fuwuhao: { title: '', body: '', tags: '', cover: '' }
  }
  const platforms = {
    douyin: { channel: 'browser_rpa', status: 'pending' },
    xiaohongshu: { channel: 'browser_rpa', status: 'pending' },
    shipinhao: { channel: 'browser_rpa', status: 'pending' },
    fuwuhao: { channel: 'browser_rpa', status: 'pending' }
  } as const
  return {
    id: 'rpa-task',
    name: 'rpa demo',
    dir,
    mediaPath,
    mediaType: 'source',
    clips: [],
    copy,
    confirmedAt: '2026-12-14T00:00:00.000Z',
    status: 'pending',
    platforms,
    createdAt: '2026-12-14T00:00:00.000Z',
    updatedAt: '2026-12-14T00:00:00.000Z'
  }
}

function createContext() {
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn(),
    setInputFiles: vi.fn(),
    fill: vi.fn(),
    locator: vi.fn(() => ({ last: () => ({ click: vi.fn() }) }))
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    on: vi.fn(),
    once: vi.fn(),
    close: vi.fn()
  }
  return { page, context }
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-rpa-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  launchPersistentContext.mockReset()
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('三平台 RPA 使用独立 profile 并完成上传与发布操作', async () => {
  const {
    createDouyinRpaAdapter,
    createShipinhaoRpaAdapter,
    createXiaohongshuRpaAdapter
  } = await import('../src/main/publish/adapters/rpa')
  const adapters = [
    ['douyin', createDouyinRpaAdapter()],
    ['xiaohongshu', createXiaohongshuRpaAdapter()],
    ['shipinhao', createShipinhaoRpaAdapter()]
  ] as const
  const pkg = makePackage()

  for (const [platform, adapter] of adapters) {
    const { page, context } = createContext()
    launchPersistentContext.mockResolvedValue(context)
    const result = await adapter.publish({ package: pkg, platform })
    expect(result.message).toContain(platform)

    const profileDir = path.join(workspace, 'rpa-profiles', platform)
    expect(launchPersistentContext).toHaveBeenCalledWith(profileDir, {
      headless: false,
      viewport: null,
      args: ['--disable-blink-features=AutomationControlled']
    })
    expect(page.waitForSelector).toHaveBeenCalledWith('input[type=file]', expect.anything())
    expect(page.setInputFiles).toHaveBeenCalledWith('input[type=file]', pkg.mediaPath)
    expect(context.close).toHaveBeenCalled()
  }

  const calls = launchPersistentContext.mock.calls
  expect(calls).toHaveLength(3)
  expect(new Set(calls.map(([profile]) => profile))).toEqual(new Set([
    path.join(workspace, 'rpa-profiles', 'douyin'),
    path.join(workspace, 'rpa-profiles', 'xiaohongshu'),
    path.join(workspace, 'rpa-profiles', 'shipinhao')
  ]))
  expect(fs.readdirSync(path.join(workspace, 'rpa-profiles')).sort())
    .toEqual(['douyin', 'shipinhao', 'xiaohongshu'])
})

test('RPA 按平台填写标题、描述并点击发布', async () => {
  const { createDouyinRpaAdapter, createXiaohongshuRpaAdapter, createShipinhaoRpaAdapter } =
    await import('../src/main/publish/adapters/rpa')
  const labels = {
    douyin: { title: '抖音标题', body: '抖音正文', tags: '#抖音' },
    xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '#小红书' },
    shipinhao: { title: '视频号标题', body: '视频号正文', tags: '#视频号' }
  }
  const pkg = makePackage()
  const platformAdapters = [
    ['douyin', createDouyinRpaAdapter(), 'https://creator.douyin.com/creator-micro/content/upload', '发布'] as const,
    ['xiaohongshu', createXiaohongshuRpaAdapter(), 'https://creator.xiaohongshu.com/publish/publish', '发布'] as const,
    ['shipinhao', createShipinhaoRpaAdapter(), 'https://channels.weixin.qq.com/platform/post/create', '发表'] as const
  ]

  for (const [platform, adapter, entryUrl, buttonText] of platformAdapters) {
    const { page, context } = createContext()
    launchPersistentContext.mockResolvedValue(context)
    await adapter.publish({ package: pkg, platform })

    expect(page.goto).toHaveBeenCalledWith(entryUrl, { waitUntil: 'domcontentloaded' })
    if (platform === 'xiaohongshu') {
      expect(page.fill).toHaveBeenCalledWith('input[placeholder*="标题"]', labels[platform].title)
      expect(page.fill).toHaveBeenLastCalledWith('[contenteditable="true"]', `${labels[platform].body}\n\n${labels[platform].tags}`)
    } else {
      expect(page.fill).toHaveBeenLastCalledWith(
        '[contenteditable="true"]',
        `${labels[platform].title}\n\n${labels[platform].body}\n\n${labels[platform].tags}`
      )
    }
    expect(page.locator).toHaveBeenCalledWith(`button:has-text("${buttonText}")`)
    expect(context.close).toHaveBeenCalled()
  }
})

test('发布按钮失败时抛错并关闭浏览器上下文', async () => {
  const { createDouyinRpaAdapter } = await import('../src/main/publish/adapters/rpa')
  const { page, context } = createContext()
  page.locator.mockImplementation(() => ({
    last: () => ({ click: vi.fn(async () => { throw new Error('publish button not found') }) })
  }))
  launchPersistentContext.mockResolvedValue(context)
  const adapter = createDouyinRpaAdapter()

  await expect(adapter.publish({ package: makePackage(), platform: 'douyin' }))
    .rejects.toThrow('publish button not found')
  expect(context.close).toHaveBeenCalled()
})

test('成片不存在时不启动浏览器', async () => {
  const { createDouyinRpaAdapter } = await import('../src/main/publish/adapters/rpa')
  const pkg = makePackage()
  fs.rmSync(pkg.mediaPath)
  const adapter = createDouyinRpaAdapter()

  await expect(adapter.publish({ package: pkg, platform: 'douyin' }))
    .rejects.toThrow('RPA 成片文件不存在')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('RPA 登录助手只打开入口且不触发发布', async () => {
  const { openRpaLogin } = await import('../src/main/publish/adapters/rpa')
  const platformAdapters = [
    ['douyin', 'https://creator.douyin.com/creator-micro/content/upload'] as const,
    ['xiaohongshu', 'https://creator.xiaohongshu.com/publish/publish'] as const,
    ['shipinhao', 'https://channels.weixin.qq.com/platform/post/create'] as const
  ]

  for (const [platform, entryUrl] of platformAdapters) {
    const { page, context } = createContext()
    context.pages.mockReturnValue([page])
    launchPersistentContext.mockResolvedValue(context)
    const result = await openRpaLogin(platform)

    expect(result.platform).toBe(platform)
    expect(result.profilePath).toBe(path.join(workspace, 'rpa-profiles', platform))
    expect(page.goto).toHaveBeenCalledWith(entryUrl, { waitUntil: 'domcontentloaded' })
    expect(page.setInputFiles).not.toHaveBeenCalled()
    expect(page.fill).not.toHaveBeenCalled()
    expect(page.locator).not.toHaveBeenCalled()
    expect(context.close).not.toHaveBeenCalled()
  }

  expect(launchPersistentContext).toHaveBeenCalledTimes(3)
})

test('登录助手重复打开复用会话，关闭后可重新打开', async () => {
  const { closeRpaLoginSessions, openRpaLogin } = await import('../src/main/publish/adapters/rpa')
  const first = createContext()
  first.context.pages.mockReturnValue([first.page])
  launchPersistentContext.mockResolvedValue(first.context)

  await openRpaLogin('douyin')
  await openRpaLogin('douyin')
  expect(launchPersistentContext).toHaveBeenCalledTimes(1)

  await closeRpaLoginSessions()
  expect(first.context.close).toHaveBeenCalledTimes(1)

  const second = createContext()
  second.context.pages.mockReturnValue([second.page])
  launchPersistentContext.mockResolvedValue(second.context)
  await openRpaLogin('douyin')
  expect(launchPersistentContext).toHaveBeenCalledTimes(2)
})

test('服务号不支持浏览器登录助手', async () => {
  const { openRpaLogin } = await import('../src/main/publish/adapters/rpa')
  await expect(openRpaLogin('fuwuhao')).rejects.toThrow('服务号使用官方 API，不需要浏览器登录')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('RPA 优先上传显式选择的发布媒体', async () => {
  const { createDouyinRpaAdapter } = await import('../src/main/publish/adapters/rpa')
  const pkg = makePackage()
  const clipPath = path.join(pkg.dir, 'clips', '01_高光片段1.mp4')
  fs.mkdirSync(path.dirname(clipPath), { recursive: true })
  fs.writeFileSync(clipPath, 'clip')
  const { page, context } = createContext()
  launchPersistentContext.mockResolvedValue(context)

  await createDouyinRpaAdapter().publish({
    package: pkg,
    platform: 'douyin',
    publishMediaPath: clipPath
  })

  expect(page.setInputFiles).toHaveBeenCalledWith('input[type=file]', clipPath)
  expect(context.close).toHaveBeenCalled()
})
