import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { AnalyticsComment } from '../src/shared/types'

const launchPersistentContext = vi.fn()
vi.mock('playwright', () => ({
  chromium: {
    launchPersistentContext: (...args: Parameters<typeof launchPersistentContext>) =>
      launchPersistentContext(...args)
  }
}))

let root = ''
let workspace = ''

function createContext() {
  const page = {
    goto: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    waitForSelector: vi.fn(),
    fill: vi.fn(),
    locator: vi.fn(() => ({ last: () => ({ click: vi.fn() }) })),
    url: vi.fn(() => 'https://platform.example/comment/wx-1')
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn().mockResolvedValue(undefined)
  }
  return { page, context }
}

function comment(): AnalyticsComment {
  const now = new Date('2026-12-14T00:00:00.000Z').toISOString()
  return {
    id: 'local-1',
    platform: 'douyin',
    contentId: 'content-1',
    externalCommentId: 'comment-1',
    author: '用户A',
    text: '测试评论',
    replySuggestion: '测试回复',
    status: 'confirmed',
    confirmedReply: '测试回复',
    confirmedAt: now,
    createdAt: now
  }
}

function writeConfig(): void {
  const config = {
    douyin: {
      commentUrlTemplate: 'https://platform.example/comment/{externalCommentId}',
      replyInputSelector: '[data-test=reply]',
      submitSelector: '[data-test=submit]',
      successSelector: '[data-test=success]'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'comment-rpa.json'), JSON.stringify(config))
}

function writeDouyinManageConfig(): void {
  const config = {
    douyin: {
      mode: 'douyin-comment-manage',
      commentUrlTemplate: 'https://creator.douyin.com/creator-micro/interactive/comment',
      replyInputSelector: 'div[placeholder^="回复 @"][contenteditable="true"]',
      submitSelector: 'button:has-text("发送")',
      successSelector: '[data-test=douyin-reply-success]'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'comment-rpa.json'), JSON.stringify(config))
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-comment-rpa-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  launchPersistentContext.mockReset()
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('未配置浏览器评论时不启动浏览器', async () => {
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const sender = createBrowserCommentSender('douyin')

  await expect(sender.send({ comment: comment(), reply: '测试回复' }))
    .rejects.toThrow('浏览器评论发送未配置')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('缺少平台评论 ID 时不启动浏览器', async () => {
  writeConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const data = comment()
  data.externalCommentId = undefined
  const sender = createBrowserCommentSender('douyin')

  await expect(sender.send({ comment: data, reply: '测试回复' }))
    .rejects.toThrow('douyin 评论缺少 externalCommentId')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('浏览器评论回复成功并确认成功选择器', async () => {
  writeConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const { page, context } = createContext()
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('douyin')

  const result = await sender.send({ comment: comment(), reply: '测试回复' })

  expect(launchPersistentContext).toHaveBeenCalledWith(
    path.join(workspace, 'rpa-profiles', 'douyin'),
    expect.anything()
  )
  expect(page.goto).toHaveBeenCalledWith('https://platform.example/comment/comment-1', {
    waitUntil: 'domcontentloaded'
  })
  expect(page.waitForSelector).toHaveBeenCalledWith('[data-test=reply]', expect.anything())
  expect(page.fill).toHaveBeenCalledWith('[data-test=reply]', '测试回复')
  expect(page.locator).toHaveBeenCalledWith('[data-test=submit]')
  expect(page.waitForSelector).toHaveBeenCalledWith('[data-test=success]', expect.anything())
  expect(result.message).toContain('评论回复已提交并确认')
  expect(context.close).not.toHaveBeenCalled()
})

test('评论配置安全检查不填写且不提交回复', async () => {
  writeConfig()
  const { checkBrowserCommentRpaConfig } = await import('../src/main/comments/adapters/browser')
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn().mockResolvedValue({}),
    fill: vi.fn(),
    locator: vi.fn().mockImplementation(() => ({
      first: () => ({ waitFor: vi.fn() }),
      count: vi.fn().mockResolvedValue(0)
    })),
    url: vi.fn(() => 'https://platform.example/comment/wx-1'),
    close: vi.fn().mockResolvedValue(undefined)
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)

  const result = await checkBrowserCommentRpaConfig('douyin', {
    externalCommentId: 'wx-1',
    contentId: 'content-1'
  })

  expect(page.goto).toHaveBeenCalledWith('https://platform.example/comment/wx-1', {
    waitUntil: 'domcontentloaded'
  })
  expect(page.waitForSelector).toHaveBeenCalledWith('[data-test=reply]', expect.anything())
  expect(page.locator).toHaveBeenCalledWith('[data-test=submit]')
  expect(page.locator).toHaveBeenCalledWith('[data-test=success]')
  expect(page.fill).not.toHaveBeenCalled()
  expect(page.close).toHaveBeenCalledTimes(1)
  expect(context.close).not.toHaveBeenCalled()
  expect(result.message).toContain('未填写、未提交回复')
})

test('评论配置检查发现回复框缺失时明确失败并关闭页面', async () => {
  writeConfig()
  const { checkBrowserCommentRpaConfig } = await import('../src/main/comments/adapters/browser')
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn().mockRejectedValue(new Error('reply selector not found')),
    fill: vi.fn(),
    locator: vi.fn(),
    url: vi.fn(() => 'https://platform.example/comment/wx-1'),
    close: vi.fn().mockResolvedValue(undefined)
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)

  await expect(checkBrowserCommentRpaConfig('douyin', { externalCommentId: 'wx-1' }))
    .rejects.toThrow('douyin 评论发送配置检查失败：reply selector not found')
  expect(page.fill).not.toHaveBeenCalled()
  expect(page.close).toHaveBeenCalledTimes(1)
})

test('提交按钮失败时返回可定位错误', async () => {
  writeConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const { page, context } = createContext()
  page.locator.mockImplementation(() => ({
    last: () => ({ click: vi.fn(async () => { throw new Error('submit button not found') }) })
  }))
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('douyin')

  await expect(sender.send({ comment: comment(), reply: '测试回复' }))
    .rejects.toThrow('douyin 评论回复发送失败：submit button not found')
  expect(page.fill).toHaveBeenCalledWith('[data-test=reply]', '测试回复')
})

test('抖音管理页模式按作品和评论 ID 精确回复', async () => {
  writeDouyinManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const page = {
    goto: vi.fn(),
    on: vi.fn((_event: string, handler: (response: unknown) => Promise<void>) => {
      void handler({
        url: () => 'https://creator.douyin.com/aweme/v1/creator/item/list/',
        json: async () => ({
          item_info_list: [{ item_id_plain: 'content-1', title: '目标作品' }]
        })
      })
    }),
    off: vi.fn(),
    getByRole: vi.fn(() => ({ first: () => ({ click: vi.fn() }) })),
    getByText: vi.fn(() => ({ first: () => ({ click: vi.fn(), waitFor: vi.fn() }) })),
    waitForSelector: vi.fn().mockResolvedValue({}),
    fill: vi.fn(),
    evaluate: vi.fn()
      .mockResolvedValueOnce({ author: '@凯哥', text: '不错不错' }),
    locator: vi.fn(() => ({
      first: () => ({ click: vi.fn(), waitFor: vi.fn() }),
      last: () => ({
        click: vi.fn(),
        fill: vi.fn(),
        waitFor: vi.fn(),
        textContent: vi.fn().mockResolvedValue('测试回复'),
        locator: vi.fn(() => ({
          isEnabled: vi.fn().mockResolvedValue(true),
          click: vi.fn()
        }))
      })
    })),
    url: vi.fn(() => 'https://creator.douyin.com/creator-micro/interactive/comment')
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('douyin')

  const result = await sender.send({ comment: comment(), reply: '测试回复' })

  expect(page.on).toHaveBeenCalledWith('response', expect.any(Function))
  expect(page.locator).toHaveBeenCalledWith('button:has-text("选择作品")')
  expect(page.getByRole).toHaveBeenCalledWith('button', { name: '目标作品' })
  expect(page.locator).toHaveBeenCalledWith('div[placeholder^="回复 @"][contenteditable="true"]')
  expect(page.getByText).toHaveBeenCalledWith('测试回复')
  expect(result.message).toContain('评论回复已提交并确认')
  expect(context.close).not.toHaveBeenCalled()
})

test('抖音评论缺少作品 ID 时不启动浏览器', async () => {
  writeDouyinManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const data = comment()
  data.contentId = undefined
  const sender = createBrowserCommentSender('douyin')

  await expect(sender.send({ comment: data, reply: '测试回复' }))
    .rejects.toThrow('douyin 评论缺少 contentId')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

test('抖音管理页模式跨响应等待目标作品', async () => {
  writeDouyinManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const responses = [
    {
      url: () => 'https://creator.douyin.com/aweme/v1/creator/item/list/',
      json: async () => ({
        has_more: true,
        item_info_list: [{ item_id_plain: 'latest-1', title: '最新作品' }]
      })
    },
    {
      url: () => 'https://creator.douyin.com/aweme/v1/creator/item/list/',
      json: async () => ({
        has_more: false,
        item_info_list: [{ item_id_plain: 'content-1', title: '目标作品' }]
      })
    }
  ]
  const page = {
    goto: vi.fn(),
    on: vi.fn((_event: string, handler: (response: unknown) => Promise<void>) => {
      for (const response of responses) void handler(response)
    }),
    off: vi.fn(),
    getByRole: vi.fn(() => ({ first: () => ({ click: vi.fn() }) })),
    getByText: vi.fn(() => ({ first: () => ({ click: vi.fn(), waitFor: vi.fn() }) })),
    waitForSelector: vi.fn().mockResolvedValue({}),
    fill: vi.fn(),
    evaluate: vi.fn()
      .mockResolvedValueOnce({ author: '@凯哥', text: '不错不错' }),
    locator: vi.fn(() => ({
      first: () => ({ click: vi.fn(), waitFor: vi.fn() }),
      last: () => ({
        click: vi.fn(),
        fill: vi.fn(),
        waitFor: vi.fn(),
        textContent: vi.fn().mockResolvedValue('测试回复'),
        locator: vi.fn(() => ({
          isEnabled: vi.fn().mockResolvedValue(true),
          click: vi.fn()
        }))
      })
    })),
    url: vi.fn(() => 'https://creator.douyin.com/creator-micro/interactive/comment')
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('douyin')

  const result = await sender.send({ comment: comment(), reply: '测试回复' })

  expect(result.message).toContain('评论回复已提交并确认')
  expect(page.off).toHaveBeenCalledWith('response', expect.any(Function))
})

test('抖音评论配置检查不填写且不提交回复', async () => {
  writeDouyinManageConfig()
  const { checkBrowserCommentRpaConfig } = await import('../src/main/comments/adapters/browser')
  const page = {
    goto: vi.fn(),
    on: vi.fn((_event: string, handler: (response: unknown) => Promise<void>) => {
      void handler({
        url: () => 'https://creator.douyin.com/aweme/v1/creator/item/list/',
        json: async () => ({
          item_info_list: [{ item_id_plain: 'content-1', title: '目标作品' }]
        })
      })
    }),
    off: vi.fn(),
    getByRole: vi.fn(() => ({ first: () => ({ click: vi.fn() }) })),
    getByText: vi.fn(() => ({ first: () => ({ click: vi.fn() }) })),
    waitForSelector: vi.fn().mockResolvedValue({}),
    fill: vi.fn(),
    evaluate: vi.fn()
      .mockResolvedValueOnce({ author: '@凯哥', text: '不错不错' }),
    locator: vi.fn(() => ({
      first: () => ({ click: vi.fn(), waitFor: vi.fn() }),
      last: () => ({ click: vi.fn(), fill: vi.fn(), waitFor: vi.fn() }),
      count: vi.fn().mockResolvedValue(1)
    })),
    url: vi.fn(() => 'https://creator.douyin.com/creator-micro/interactive/comment'),
    close: vi.fn().mockResolvedValue(undefined)
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)

  const result = await checkBrowserCommentRpaConfig('douyin', {
    externalCommentId: 'comment-1',
    contentId: 'content-1'
  })

  expect(page.evaluate).toHaveBeenCalledWith(expect.any(Function), 'comment-1')
  expect(page.waitForSelector).toHaveBeenCalledWith(
    'div[placeholder^="回复 @"][contenteditable="true"]',
    expect.anything()
  )
  expect(page.locator).toHaveBeenCalledWith('button:has-text("发送")')
  expect(page.fill).not.toHaveBeenCalled()
  expect(page.close).toHaveBeenCalledTimes(1)
  expect(context.close).not.toHaveBeenCalled()
  expect(result.message).toContain('未填写、未提交回复')
})

function writeXiaohongshuManageConfig(): void {
  const config = {
    xiaohongshu: {
      mode: 'xiaohongshu-comment-manage',
      commentUrlTemplate: 'https://creator.xiaohongshu.com/new/note-manager',
      replyInputSelector: 'div.comment-reply-input__editor[contenteditable="true"]',
      submitSelector: 'button:has-text("发送")',
      successSelector: '.comment-manager__list'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'comment-rpa.json'), JSON.stringify(config))
}

test('小红书管理页模式按笔记和评论 ID 精确回复', async () => {
  writeXiaohongshuManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')

  const commentPage = {
    waitForLoadState: vi.fn(),
    waitForSelector: vi.fn(),
    locator: vi.fn((selector: string) => {
      if (selector.startsWith('article.comment-row')) {
        return {
          first: () => ({
            count: vi.fn().mockResolvedValue(1),
            locator: (inner: string) => ({
              first: () => ({
                click: vi.fn().mockImplementation(async () => {
                  expect(inner).toBe('button[aria-label="回复评论"]')
                })
              })
            })
          })
        }
      }
      if (selector.includes('comment-reply-input__editor')) {
        const submit = {
          isEnabled: vi.fn().mockResolvedValue(true),
          click: vi.fn()
        }
        const input = {
          waitFor: vi.fn(),
          click: vi.fn(),
          fill: vi.fn().mockImplementation(async (value: string) => {
            expect(value).toBe('测试回复')
          }),
          textContent: vi.fn().mockResolvedValue('测试回复'),
          locator: vi.fn(() => submit)
        }
        return { last: () => input }
      }
      return {
        getByText: () => ({ first: () => ({ waitFor: vi.fn() }) })
      }
    }),
    url: vi.fn(() => 'https://creator.xiaohongshu.com/new/comment-manager?noteId=note-1')
  }
  const listPage = {
    goto: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    waitForSelector: vi.fn(),
    evaluate: vi.fn().mockResolvedValue(0),
    locator: vi.fn(() => ({
      nth: () => ({
        locator: (selector: string) => ({
          first: () => ({
            click: vi.fn().mockImplementation(async () => {
              expect(selector).toBe('button[aria-label="评论管理"]')
            })
          })
        })
      })
    })),
    context: vi.fn(() => context),
    url: vi.fn(() => 'https://creator.xiaohongshu.com/new/note-manager')
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => listPage),
    waitForEvent: vi.fn(async (event: string) => {
      expect(event).toBe('page')
      return commentPage
    }),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('xiaohongshu')

  const result = await sender.send({ comment: { ...comment(), platform: 'xiaohongshu' }, reply: '测试回复' })

  expect(listPage.evaluate).toHaveBeenCalledWith(expect.any(Function), 'content-1')
  expect(context.waitForEvent).toHaveBeenCalledWith('page', expect.anything())
  expect(commentPage.locator).toHaveBeenCalledWith(
    'article.comment-row[data-comment-id="comment-1"]'
  )
  expect(commentPage.locator).toHaveBeenCalledWith(
    'div.comment-reply-input__editor[contenteditable="true"]'
  )
  expect(result.url).toContain('noteId=note-1')
  expect(result.message).toContain('评论回复已提交并确认')
})

test('小红书找不到目标评论时失败且不填写', async () => {
  writeXiaohongshuManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')

  const commentPage = {
    waitForLoadState: vi.fn(),
    waitForSelector: vi.fn(),
    locator: vi.fn(() => ({
      first: () => ({ count: vi.fn().mockResolvedValue(0), locator: vi.fn() })
    })),
    fill: vi.fn(),
    url: vi.fn(() => 'https://creator.xiaohongshu.com/new/comment-manager')
  }
  const listPage = {
    goto: vi.fn(),
    on: vi.fn(),
    off: vi.fn(),
    waitForSelector: vi.fn(),
    evaluate: vi.fn().mockResolvedValue(0),
    locator: vi.fn(() => ({
      nth: () => ({ locator: () => ({ first: () => ({ click: vi.fn() }) }) })
    })),
    context: vi.fn(() => ({ waitForEvent: vi.fn(async () => commentPage) })),
    url: vi.fn()
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => listPage),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('xiaohongshu')

  await expect(sender.send({ comment: { ...comment(), platform: 'xiaohongshu' }, reply: '测试回复' }))
    .rejects.toThrow('找不到小红书评论：comment-1')
  expect(commentPage.fill).not.toHaveBeenCalled()
})

test('小红书评论缺少作品 ID 时不启动浏览器', async () => {
  writeXiaohongshuManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')
  const data = { ...comment(), platform: 'xiaohongshu' as const, contentId: undefined }
  const sender = createBrowserCommentSender('xiaohongshu')

  await expect(sender.send({ comment: data, reply: '测试回复' }))
    .rejects.toThrow('xiaohongshu 评论缺少 contentId')
  expect(launchPersistentContext).not.toHaveBeenCalled()
})

function writeShipinhaoManageConfig(): void {
  const config = {
    shipinhao: {
      mode: 'shipinhao-comment-manage',
      commentUrlTemplate: 'https://channels.weixin.qq.com/platform/interaction/comment?isImageMode=0',
      replyInputSelector: 'textarea.create-input',
      submitSelector: 'text="评论"',
      successSelector: '.comment-item'
    }
  }
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'comment-rpa.json'), JSON.stringify(config))
}

test('视频号管理页模式按作品和评论 Vue 数据精确回复', async () => {
  writeShipinhaoManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')

  const frame = {
    waitForSelector: vi.fn(),
    evaluate: vi.fn()
      .mockResolvedValueOnce(0)
      .mockResolvedValueOnce(0),
    url: vi.fn(() => 'https://channels.weixin.qq.com/platform/interaction/comment'),
    locator: vi.fn((selector: string) => {
      if (selector === 'textarea.create-input') {
        const submit = { isEnabled: vi.fn().mockResolvedValue(true), click: vi.fn() }
        return {
          last: () => ({
            waitFor: vi.fn(),
            click: vi.fn(),
            fill: vi.fn(),
            inputValue: vi.fn().mockResolvedValue('测试回复'),
            locator: vi.fn(() => submit)
          })
        }
      }
      if (selector === '.comment-feed-wrap' || selector === '.comment-item') {
        return {
          nth: () => ({
            click: vi.fn(),
            locator: (inner: string) => ({
              first: () => ({
                click: vi.fn().mockImplementation(async () => {
                  expect(inner).toBe('.action-item')
                })
              })
            })
          }),
          getByText: () => ({ first: () => ({ waitFor: vi.fn() }) })
        }
      }
      return { first: () => ({ click: vi.fn() }) }
    })
  }
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn(),
    frames: vi.fn(() => [{ name: vi.fn(() => 'interaction'), ...frame }]),
    url: vi.fn(() => 'https://channels.weixin.qq.com/platform/interaction/comment')
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('shipinhao')

  const result = await sender.send({ comment: { ...comment(), platform: 'shipinhao' }, reply: '测试回复' })

  expect(page.waitForSelector).toHaveBeenCalledWith('iframe[name="interaction"]', expect.anything())
  expect(frame.evaluate).toHaveBeenNthCalledWith(1, expect.any(Function), 'content-1')
  expect(frame.evaluate).toHaveBeenNthCalledWith(2, expect.any(Function), 'comment-1')
  expect(frame.locator).toHaveBeenCalledWith('textarea.create-input')
  expect(result.message).toContain('评论回复已提交并确认')
})

test('视频号找不到目标作品时失败且不填写', async () => {
  writeShipinhaoManageConfig()
  const { createBrowserCommentSender } = await import('../src/main/comments/adapters/browser')

  const frame = {
    waitForSelector: vi.fn(),
    evaluate: vi.fn().mockResolvedValue(null),
    locator: vi.fn(),
    fill: vi.fn()
  }
  const page = {
    goto: vi.fn(),
    waitForSelector: vi.fn(),
    frames: vi.fn(() => [{ name: vi.fn(() => 'interaction'), ...frame }]),
    url: vi.fn()
  }
  const context = {
    pages: vi.fn(() => [] as unknown[]),
    newPage: vi.fn(async () => page),
    once: vi.fn(),
    close: vi.fn()
  }
  launchPersistentContext.mockResolvedValue(context)
  const sender = createBrowserCommentSender('shipinhao')

  await expect(sender.send({ comment: { ...comment(), platform: 'shipinhao' }, reply: '测试回复' }))
    .rejects.toThrow('找不到视频号作品：content-1')
  expect(frame.fill).not.toHaveBeenCalled()
})
