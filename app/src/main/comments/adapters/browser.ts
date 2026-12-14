import fs from 'node:fs'
import path from 'node:path'
import type { CommentSendResult, CommentSender } from '../../analytics'
import { openRpaCommentPage } from '../../publish/adapters/rpa'
import type { WbPlatform } from '../../../shared/types'

export interface BrowserCommentPlatformConfig {
  commentUrlTemplate: string
  replyInputSelector: string
  submitSelector: string
  successSelector: string
}

type BrowserCommentConfig = Partial<
  Record<Exclude<WbPlatform, 'fuwuhao'>, BrowserCommentPlatformConfig>
>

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

      const commentUrl = config.commentUrlTemplate
        .replaceAll('{externalCommentId}', encodeURIComponent(externalCommentId))
        .replaceAll('{contentId}', encodeURIComponent(comment.contentId ?? ''))
        .replaceAll('{commentId}', encodeURIComponent(comment.id))

      const page = await openRpaCommentPage(platform, commentUrl)
      try {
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
