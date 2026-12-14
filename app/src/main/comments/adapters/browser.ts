import fs from 'node:fs'
import path from 'node:path'
import type { Page } from 'playwright'
import type { CommentSendResult, CommentSender } from '../../analytics'
import { openRpaCommentPage } from '../../publish/adapters/rpa'
import type { CommentRpaCheckInput, CommentRpaCheckResult, WbPlatform } from '../../../shared/types'

export interface BrowserCommentPlatformConfig {
  commentUrlTemplate: string
  replyInputSelector: string
  submitSelector: string
  successSelector: string
  mode?: 'douyin-comment-manage'
}

type BrowserCommentConfig = Partial<
  Record<Exclude<WbPlatform, 'fuwuhao'>, BrowserCommentPlatformConfig>
>

interface DouyinItemListPayload {
  item_info_list?: DouyinWorkItem[]
  has_more?: unknown
}

interface DouyinWorkItem {
  item_id_plain?: unknown
  title?: unknown
}

function waitForDouyinWorkItem(
  page: Page,
  contentId: string,
  timeout = 60_000
): Promise<DouyinWorkItem> {
  let timer: NodeJS.Timeout | undefined
  let cleanup: (() => void) | undefined

  return new Promise<DouyinWorkItem>((resolve, reject) => {
    const finish = (error: unknown, item?: DouyinWorkItem) => {
      cleanup?.()
      if (error) reject(error instanceof Error ? error : new Error(String(error)))
      else resolve(item!)
    }

    const onResponse = async (response: { url(): string; json(): Promise<unknown> }) => {
      if (!response.url().includes('/aweme/v1/creator/item/list/')) return
      try {
        const payload = await response.json() as DouyinItemListPayload
        const item = payload.item_info_list?.find(
          (entry) => entry.item_id_plain === contentId
        )
        if (item?.title) {
          finish(null, item)
          return
        }
        if (!payload.has_more) {
          finish(new Error(`抖音作品列表中找不到作品：${contentId}`))
        }
      } catch {
        // 单个非 JSON 响应可以忽略，继续等待后续作品列表响应。
      }
    }

    timer = setTimeout(() => {
      finish(new Error(`等待抖音作品列表超时：${contentId}`))
    }, timeout)
    cleanup = () => {
      if (timer) clearTimeout(timer)
      page.off('response', onResponse)
    }
    page.on('response', onResponse)
  })
}

interface DouyinTargetComment {
  author?: unknown
  text?: unknown
}

interface DouyinFiberNode {
  memoizedProps?: unknown
  return?: DouyinFiberNode | null
}

interface DouyinBrowserNode {
  [key: string]: unknown
  textContent?: string | null
  offsetParent?: unknown
  parentElement?: DouyinBrowserNode | null
  click?: () => void
  getAttribute?: (name: string) => string | null
}

interface DouyinBrowserDocument {
  querySelectorAll(selector: string): Iterable<DouyinBrowserNode>
}

function getConfigPath(): string {
  const workspace = process.env['WB_ROOT']
    ?? process.env['LEEDesk_WORKSPACE']
    ?? path.join(process.cwd(), 'workbench')
  return path.join(workspace, 'config', 'comment-rpa.json')
}

function readConfig(platform: Exclude<WbPlatform, 'fuwuhao'>): BrowserCommentPlatformConfig {
  const configPath = getConfigPath()
  if (!fs.existsSync(configPath)) {
    throw new Error('浏览器评论发送未配置：workbench/config/comment-rpa.json 不存在')
  }

  let parsed: BrowserCommentConfig
  try {
    parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as BrowserCommentConfig
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`浏览器评论配置损坏：workbench/config/comment-rpa.json：${message}`)
  }

  const config = parsed[platform]
  if (!config) throw new Error(`浏览器评论配置缺少 ${platform} 平台`)
  for (const key of [
    'commentUrlTemplate',
    'replyInputSelector',
    'submitSelector',
    'successSelector'
  ] as const) {
    if (!config[key]?.trim()) {
      throw new Error(`浏览器评论配置缺少 ${platform}.${key}`)
    }
  }
  return config
}

function buildCommentUrl(
  config: BrowserCommentPlatformConfig,
  input: { externalCommentId: string; contentId?: string; localCommentId: string }
): string {
  return config.commentUrlTemplate
    .replaceAll('{externalCommentId}', encodeURIComponent(input.externalCommentId))
    .replaceAll('{contentId}', encodeURIComponent(input.contentId ?? ''))
    .replaceAll('{commentId}', encodeURIComponent(input.localCommentId))
}

async function selectDouyinWork(
  page: Page,
  contentId: string
): Promise<void> {
  const workItemPromise = waitForDouyinWorkItem(page, contentId)
  await page.locator('button:has-text("选择作品")').first().click({ timeout: 30_000 })
  const item = await workItemPromise
  if (!item?.title) {
    throw new Error(`抖音作品列表中找不到作品：${contentId}`)
  }

  // 网络响应先于 React 渲染完成，因此这里必须等待目标卡片可点击后再操作。
  await page
    .getByRole('button', { name: String(item.title) })
    .first()
    .click({ timeout: 30_000 })
}

async function openDouyinTargetCommentReply(
  page: Page,
  externalCommentId: string
): Promise<DouyinTargetComment> {
  const replyControl = page.locator('text="回复"').first()
  try {
    await replyControl.waitFor({ state: 'visible', timeout: 10_000 })
  } catch {
    // 抖音偶发在切换作品后渲染“暂无更多评论”，需要点击平台自带刷新。
    const refreshControl = page.getByText('点击刷新').first()
    await refreshControl.click({ timeout: 5_000 })
    await replyControl.waitFor({ state: 'visible', timeout: 30_000 })
  }

  const target = await page.evaluate<DouyinTargetComment | null, string>((commentId) => {
    const browserDocument = (globalThis as unknown as {
      document?: DouyinBrowserDocument
    }).document
    if (!browserDocument) return null

    function getReactFiber(element: DouyinBrowserNode | null | undefined): DouyinFiberNode | null {
      if (!element) return null
      const key = Object.keys(element).find((name) => name.startsWith('__reactFiber$'))
      return key ? element[key] as DouyinFiberNode : null
    }

    function findTargetInFiber(root: DouyinBrowserNode | null | undefined): DouyinTargetComment | null {
      let fiber = getReactFiber(root)
      for (let depth = 0; depth < 24 && fiber; depth += 1, fiber = fiber.return ?? null) {
        const props = fiber.memoizedProps as { id?: unknown; cid?: unknown; username?: unknown; content?: unknown } | undefined
        if (props && (props.id === commentId || props.cid === commentId)) {
          return {
            author: props.username,
            text: props.content
          }
        }
      }
      return null
    }

    // 抖音评论操作区的「回复」不是 button，而是可点击 div。
    for (const button of [...browserDocument.querySelectorAll('div, button, span')]) {
      if (button.textContent?.trim() !== '回复' || !button.offsetParent) continue
      let parent = button.parentElement
      for (let depth = 0; depth < 16 && parent; depth += 1, parent = parent.parentElement) {
        const found = findTargetInFiber(parent)
        if (found) {
          button.click?.()
          return found
        }
      }
    }
    return null
  }, externalCommentId)

  if (!target) {
    throw new Error(`找不到抖音评论：${externalCommentId}`)
  }
  return target
}

async function sendDouyinManagedReply(
  page: Page,
  reply: string
): Promise<void> {
  const input = page
    .locator('div[placeholder^="回复 @"][contenteditable="true"]')
    .last()
  await input.waitFor({ state: 'visible', timeout: 30_000 })
  await input.click({ timeout: 10_000 })
  await input.fill(reply)

  // contenteditable 可能被 React 重渲染，发送前必须确认文本仍存在。
  const inputText = (await input.textContent())?.trim()
  if (inputText !== reply) {
    throw new Error(`抖音回复文本未写入：${inputText ?? ''}`)
  }

  // 不能全局选最后一个「发送」，必须使用目标回复框所在容器里的发送按钮。
  const submit = input.locator(
    'xpath=ancestor::div[.//button[normalize-space()="发送"]][1]//button[normalize-space()="发送"]'
  )
  if (!(await submit.isEnabled({ timeout: 10_000 }))) {
    throw new Error('抖音目标发送按钮不可用')
  }
  await submit.click({ timeout: 10_000 })

  // 抖音不一定显示“发送成功”toast；成功回执使用回复文本出现在评论列表。
  await page.getByText(reply).first().waitFor({
    state: 'visible',
    timeout: 30_000
  })
}

export function createBrowserCommentSender(
  platform: Exclude<WbPlatform, 'fuwuhao'>
): CommentSender {
  return {
    async send({ comment, reply }): Promise<CommentSendResult> {
      const config = readConfig(platform)
      const externalCommentId = comment.externalCommentId?.trim()
      if (!externalCommentId) {
        throw new Error(`${platform} 评论缺少 externalCommentId，不能通过浏览器回复`)
      }

      const contentId = comment.contentId?.trim()
      if (config.mode === 'douyin-comment-manage' && !contentId) {
        throw new Error('douyin 评论缺少 contentId，不能通过浏览器回复')
      }
      const commentUrl = buildCommentUrl(config, {
        externalCommentId,
        contentId,
        localCommentId: comment.id
      })

      const page = await openRpaCommentPage(platform, commentUrl)
      try {
        if (config.mode === 'douyin-comment-manage') {
          await selectDouyinWork(page, contentId!)
          await openDouyinTargetCommentReply(page, externalCommentId)
        }
        if (config.mode === 'douyin-comment-manage') {
          await sendDouyinManagedReply(page, reply)
        } else {
          await page.waitForSelector(config.replyInputSelector, {
            state: 'visible',
            timeout: 30_000
          })
          await page.fill(config.replyInputSelector, reply)
          await page.locator(config.submitSelector).last().click({ timeout: 30_000 })
          await page.waitForSelector(config.successSelector, {
            state: 'visible',
            timeout: 30_000
          })
        }
        return {
          url: page.url(),
          message: `${platform} 评论回复已提交并确认：${externalCommentId}`
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error)
        throw new Error(`${platform} 评论回复发送失败：${message}`)
      }
    }
  }
}

export async function checkBrowserCommentRpaConfig(
  platform: Exclude<WbPlatform, 'fuwuhao'>,
  input: Omit<CommentRpaCheckInput, 'platform'> = {}
): Promise<CommentRpaCheckResult> {
  const config = readConfig(platform)
  const externalCommentId = input.externalCommentId?.trim() || 'rpa-config-check'
  const contentId = input.contentId?.trim() || ''
  if (config.mode === 'douyin-comment-manage' && !contentId) {
    throw new Error('douyin 评论配置检查缺少 contentId')
  }
  const url = buildCommentUrl(config, {
    externalCommentId,
    contentId,
    localCommentId: 'rpa-config-check'
  })

  let page: Page | null = null
  try {
    page = await openRpaCommentPage(platform, url)
    if (config.mode === 'douyin-comment-manage') {
      await selectDouyinWork(page, contentId)
      await openDouyinTargetCommentReply(page, externalCommentId)
    }
    await page.waitForSelector(config.replyInputSelector, {
      state: 'visible',
      timeout: 15_000
    })
    const submitButton = page.locator(config.submitSelector).first()
    await submitButton.waitFor({ state: 'visible', timeout: 15_000 })
    await page.locator(config.successSelector).count()

    return {
      platform,
      url,
      replyInputSelector: config.replyInputSelector,
      submitSelector: config.submitSelector,
      successSelector: config.successSelector,
      message: '评论发送配置检查通过；本次未填写、未提交回复。'
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    throw new Error(`${platform} 评论发送配置检查失败：${message}`)
  } finally {
    if (page) await page.close().catch(() => undefined)
  }
}
