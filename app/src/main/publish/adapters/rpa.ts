import { chromium, type BrowserContext, type Page } from 'playwright'
import fs from 'node:fs'
import path from 'node:path'
import type { PublishAdapter, PublishAdapterInput, PublishAdapterResult } from '../index'
import type { RpaLoginSession, WbPlatform } from '../../../shared/types'

interface RpaPlatformConfig {
  entryUrl: string
  fileSelector: string
  titleSelector?: string
  descriptionSelector?: string
  publishSelector: string
}

const RPA_CONFIG: Record<Exclude<WbPlatform, 'fuwuhao'>, RpaPlatformConfig> = {
  douyin: {
    entryUrl: 'https://creator.douyin.com/creator-micro/content/upload',
    fileSelector: 'input[type=file]',
    descriptionSelector: '[contenteditable="true"]',
    publishSelector: 'button:has-text("发布")'
  },
  xiaohongshu: {
    entryUrl: 'https://creator.xiaohongshu.com/publish/publish',
    fileSelector: 'input[type=file]',
    titleSelector: 'input[placeholder*="标题"]',
    descriptionSelector: '[contenteditable="true"]',
    publishSelector: 'button:has-text("发布")'
  },
  shipinhao: {
    entryUrl: 'https://channels.weixin.qq.com/platform/post/create',
    fileSelector: 'input[type=file]',
    descriptionSelector: '[contenteditable="true"]',
    publishSelector: 'button:has-text("发表")'
  }
}

const loginSessions = new Map<Exclude<WbPlatform, 'fuwuhao'>, BrowserContext>()
const openingLogins = new Map<Exclude<WbPlatform, 'fuwuhao'>, Promise<LoginSession>>()

interface LoginSession {
  context: BrowserContext
  profilePath: string
}

function getProfileDir(platform: Exclude<WbPlatform, 'fuwuhao'>): string {
  const workspace = process.env['WB_ROOT']
    ?? (process.env['LEEDesk_WORKSPACE'] ?? path.join(process.cwd(), 'workbench'))
  return path.join(workspace, 'rpa-profiles', platform)
}

function copyText(pkg: PublishAdapterInput['package'], platform: WbPlatform): {
  title: string
  description: string
} {
  const doc = pkg.copy[platform]
  const title = doc.title.trim() || pkg.name
  const tags = doc.tags.trim()
  const body = doc.body.trim()
  const description = [body, tags].filter(Boolean).join('\n\n')
  return { title, description: description || title }
}

async function publishWithRpa(
  platform: Exclude<WbPlatform, 'fuwuhao'>,
  input: PublishAdapterInput
): Promise<PublishAdapterResult> {
  const config = RPA_CONFIG[platform]
  const mediaPath = input.publishMediaPath ?? input.package.mediaPath
  if (!fs.existsSync(mediaPath)) {
    throw new Error(`RPA 成片文件不存在：${mediaPath}`)
  }

  const profileDir = getProfileDir(platform)
  fs.mkdirSync(profileDir, { recursive: true })
  const context = await chromium.launchPersistentContext(profileDir, {
    headless: false,
    viewport: null,
    args: ['--disable-blink-features=AutomationControlled']
  })

  try {
    const page: Page = context.pages()[0] ?? await context.newPage()
    await page.goto(config.entryUrl, { waitUntil: 'domcontentloaded' })
    // 第一次使用时，用户可在这个独立浏览器里完成人工登录；
    // 登录态会留在平台专属 profile，后续发布复用。
    await page.waitForSelector(config.fileSelector, {
      state: 'visible',
      timeout: 5 * 60_000
    })
    await page.setInputFiles(config.fileSelector, mediaPath)

    const text = copyText(input.package, platform)
    if (config.titleSelector) {
      await page.fill(config.titleSelector, text.title)
    }
    if (config.descriptionSelector) {
      const description = config.titleSelector
        ? text.description
        : [text.title, text.description].filter(Boolean).join('\n\n')
      await page.fill(config.descriptionSelector, description)
    }

    await page.locator(config.publishSelector).last().click({ timeout: 30_000 })
    return {
      message: `${platform} 发布请求已在独立浏览器中提交，请在浏览器确认平台结果`
    }
  } finally {
    await context.close()
  }
}

async function getOrCreateLoginSession(
  platform: Exclude<WbPlatform, 'fuwuhao'>
): Promise<LoginSession> {
  const existing = loginSessions.get(platform)
  if (existing) return { context: existing, profilePath: getProfileDir(platform) }

  const opening = openingLogins.get(platform)
  if (opening) return opening

  const launch = (async (): Promise<LoginSession> => {
    const profilePath = getProfileDir(platform)
    fs.mkdirSync(profilePath, { recursive: true })
    const context = await chromium.launchPersistentContext(profilePath, {
      headless: false,
      viewport: null,
      args: ['--disable-blink-features=AutomationControlled']
    })
    loginSessions.set(platform, context)
    context.once('close', () => {
      if (loginSessions.get(platform) === context) loginSessions.delete(platform)
    })
    return { context, profilePath }
  })()

  openingLogins.set(platform, launch)
  try {
    return await launch
  } finally {
    openingLogins.delete(platform)
  }
}

export async function openRpaLogin(platform: WbPlatform): Promise<RpaLoginSession> {
  if (platform === 'fuwuhao') throw new Error('服务号使用官方 API，不需要浏览器登录')
  const config = RPA_CONFIG[platform]
  const session = await getOrCreateLoginSession(platform)
  const page: Page = session.context.pages()[0] ?? await session.context.newPage()
  await page.goto(config.entryUrl, { waitUntil: 'domcontentloaded' })
  return {
    platform,
    profilePath: session.profilePath,
    message: `${platform} 登录浏览器已打开；请完成人工登录后关闭浏览器或留在后台。登录助手不会上传内容或发布。`
  }
}

export async function openRpaPage(
  platform: Exclude<WbPlatform, 'fuwuhao'>,
  url: string
): Promise<Page> {
  const session = await getOrCreateLoginSession(platform)
  const page = await session.context.newPage()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  return page
}

export async function openRpaCommentPage(
  platform: Exclude<WbPlatform, 'fuwuhao'>,
  commentUrl: string
): Promise<Page> {
  return openRpaPage(platform, commentUrl)
}

export async function closeRpaLoginSessions(): Promise<void> {
  const contexts = [...loginSessions.values()]
  loginSessions.clear()
  await Promise.allSettled(contexts.map((context) => context.close()))
}

export function createDouyinRpaAdapter(): PublishAdapter {
  return {
    publish: (input) => publishWithRpa('douyin', input)
  }
}

export function createXiaohongshuRpaAdapter(): PublishAdapter {
  return {
    publish: (input) => publishWithRpa('xiaohongshu', input)
  }
}

export function createShipinhaoRpaAdapter(): PublishAdapter {
  return {
    publish: (input) => publishWithRpa('shipinhao', input)
  }
}

export function rpaProfileExists(platform: Exclude<WbPlatform, 'fuwuhao'>): boolean {
  const dir = getProfileDir(platform)
  return fs.existsSync(dir) && fs.readdirSync(dir).length > 0
}
