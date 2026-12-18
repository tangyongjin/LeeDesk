import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const electronPaths = vi.hoisted(() => ({
  appPath: '',
  userData: ''
}))

vi.mock('electron', () => ({
  app: {
    isPackaged: false,
    getAppPath: () => electronPaths.appPath,
    getPath: () => electronPaths.userData
  },
  Notification: Object.assign(function Notification() {}, {
    isSupported: () => false
  })
}))

let root = ''
let workspace = ''

async function loadPublish() {
  vi.resetModules()
  process.env.WB_ROOT = workspace
  electronPaths.appPath = path.join(root, 'app')
  electronPaths.userData = path.join(root, 'userdata')
  return await import('../src/main/publish')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-publish-'))
  workspace = path.join(root, 'workbench')
  fs.mkdirSync(path.join(workspace, 'output', '2026-12-14-demo'), { recursive: true })
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('确认 manifest 转为发布包并持久化', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-1',
    task: 'demo',
    status: 'confirmed',
    source: mediaPath,
    dir: taskDir,
    transcript: path.join(taskDir, 'transcript.json'),
    clips: [{ index: 1, title: '高光', start: 0, end: 30 }],
    copy: {
      douyin: { title: '抖音标题', body: '内容', tags: '#demo', cover: '封面' },
      xiaohongshu: { title: '', body: '', tags: '', cover: '' },
      shipinhao: { title: '', body: '', tags: '', cover: '' },
      fuwuhao: { title: '', body: '', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  const packages = publish.scanPublishPackages()
  expect(packages).toHaveLength(1)
  expect(packages[0]).toMatchObject({
    id: 'task-1',
    taskId: 'task-1',
    name: 'demo',
    mediaPath,
    mediaType: 'source',
    status: 'pending'
  })
  expect(packages[0].platforms.douyin).toMatchObject({
    channel: 'browser_rpa',
    status: 'pending'
  })
  expect(packages[0].platforms.fuwuhao).toMatchObject({
    channel: 'wechat_service_api',
    status: 'pending'
  })

  const persisted = JSON.parse(
    fs.readFileSync(path.join(workspace, 'publish', 'packages.json'), 'utf8')
  ) as unknown[]
  expect(persisted).toHaveLength(1)

  const rescanned = publish.scanPublishPackages()
  expect(rescanned).toHaveLength(1)
  expect(rescanned[0].platforms.douyin.status).toBe('pending')
  expect(publish.listPublishPackages()).toHaveLength(1)
})

test('已确认发布包自动关联 clips 目录下的渲染切片', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.mkdirSync(path.join(taskDir, 'clips'), { recursive: true })
  const clipPath = path.join(taskDir, 'clips', '01_高光片段1.mp4')
  fs.writeFileSync(clipPath, 'rendered clip')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-clips',
    task: 'clip-demo',
    status: 'confirmed',
    source: mediaPath,
    confirmedAt: '2026-12-14T00:00:00.000Z',
    clips: [
      { index: 1, title: '高光片段1', start: 0, end: 30 },
      { index: 2, title: '未渲染切片', start: 30, end: 60 }
    ]
  }))

  const publish = await loadPublish()
  const packages = publish.scanPublishPackages()
  expect(packages[0].clips[0].file).toBe(clipPath)
  expect(packages[0].clips[1].file).toBeUndefined()

  const listed = publish.listPublishPackages().find((item) => item.id === 'task-clips')
  expect(listed?.clips[0].file).toBe(clipPath)
  expect(listed?.clips[1].file).toBeUndefined()
})

test('mock 通道成功与失败状态分别持久化', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-1',
    task: 'demo',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '抖音标题', body: '抖音正文', tags: '', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
      shipinhao: { title: '', body: '', tags: '', cover: '' },
      fuwuhao: { title: '', body: '', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()

  let douyinCalls = 0
  let xiaohongshuCalls = 0
  publish.registerPublishAdapter('douyin', {
    publish: async () => {
      douyinCalls += 1
      return { url: 'https://example.com/douyin', message: '发布成功' }
    }
  })
  publish.registerPublishAdapter('xiaohongshu', {
    publish: async () => {
      xiaohongshuCalls += 1
      throw new Error('平台上传失败')
    }
  })

  await expect(publish.publishPackage('task-1', ['douyin', 'xiaohongshu']))
    .rejects.toThrow('xiaohongshu: 平台上传失败')

  expect(douyinCalls).toBe(1)
  expect(xiaohongshuCalls).toBe(1)
  const result = publish.listPublishPackages().find((item) => item.id === 'task-1')
  expect(result?.status).toBe('failed')
  expect(result?.platforms.douyin).toMatchObject({
    status: 'succeeded',
    url: 'https://example.com/douyin'
  })
  expect(result?.platforms.xiaohongshu).toMatchObject({
    status: 'failed',
    message: '平台上传失败'
  })

  const persisted = JSON.parse(
    fs.readFileSync(path.join(workspace, 'publish', 'packages.json'), 'utf8')
  ) as Array<{ platforms: Record<string, { status: string }> }>
  expect(persisted[0].platforms.douyin.status).toBe('succeeded')
  expect(persisted[0].platforms.xiaohongshu.status).toBe('failed')
})

test('缺失目标平台文案时发布闸门拦截且不调用适配器', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-copy-guard',
    task: 'copy-guard',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '  ', body: '抖音正文', tags: '', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '', tags: '', cover: '' },
      shipinhao: { title: '视频号标题', body: '视频号正文', tags: '', cover: '' },
      fuwuhao: { title: '服务号标题', body: '服务号正文', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()
  let calls = 0
  publish.registerPublishAdapter('douyin', {
    publish: async () => {
      calls += 1
      return { url: 'https://example.com/douyin' }
    }
  })

  await expect(publish.publishPackage('task-copy-guard', ['douyin', 'xiaohongshu']))
    .rejects.toThrow('文案未补全：抖音标题、小红书正文')
  expect(calls).toBe(0)

  const result = publish.listPublishPackages().find((item) => item.id === 'task-copy-guard')
  expect(result?.status).toBe('pending')
  expect(result?.platforms.douyin.status).toBe('pending')
  expect(result?.platforms.xiaohongshu.status).toBe('pending')
})

test('完整目标平台文案通过闸门并调用适配器', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-copy-ready',
    task: 'copy-ready',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '抖音标题', body: '抖音正文', tags: '#demo', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
      shipinhao: { title: '', body: '', tags: '', cover: '' },
      fuwuhao: { title: '', body: '', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()
  let calls = 0
  publish.registerPublishAdapter('douyin', {
    publish: async () => {
      calls += 1
      return { url: 'https://example.com/douyin' }
    }
  })

  const result = await publish.publishPackage('task-copy-ready', ['douyin'])
  expect(calls).toBe(1)
  expect(result.platforms.douyin.status).toBe('succeeded')
})

test('未注册适配器时安全失败且不调用外部动作', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-safe',
    task: 'safe-demo',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '', body: '', tags: '', cover: '' },
      xiaohongshu: { title: '', body: '', tags: '', cover: '' },
      shipinhao: { title: '视频号标题', body: '视频号正文', tags: '', cover: '' },
      fuwuhao: { title: '', body: '', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()
  publish.clearPublishAdapters()

  await expect(publish.publishPackage('task-safe', ['shipinhao']))
    .rejects.toThrow('发布通道尚未接入：shipinhao')

  const result = publish.listPublishPackages().find((item) => item.id === 'task-safe')
  expect(result?.platforms.shipinhao).toMatchObject({
    status: 'failed',
    message: '发布通道尚未接入'
  })
})

test('发布失败重试只调用失败平台且不重复成功平台', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'video.mp4')
  fs.writeFileSync(mediaPath, 'video')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-retry',
    task: 'retry-demo',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '抖音标题', body: '抖音正文', tags: '', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
      shipinhao: { title: '', body: '', tags: '', cover: '' },
      fuwuhao: { title: '', body: '', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()

  let douyinCalls = 0
  let xiaohongshuCalls = 0
  publish.registerPublishAdapter('douyin', {
    publish: async () => {
      douyinCalls += 1
      return { url: 'https://example.com/douyin', message: '首次成功' }
    }
  })
  publish.registerPublishAdapter('xiaohongshu', {
    publish: async () => {
      xiaohongshuCalls += 1
      if (xiaohongshuCalls === 1) throw new Error('首次失败')
      return { url: 'https://example.com/xhs', message: '重试成功' }
    }
  })

  await expect(publish.publishPackage('task-retry', ['douyin', 'xiaohongshu']))
    .rejects.toThrow('xiaohongshu: 首次失败')
  expect(douyinCalls).toBe(1)
  expect(xiaohongshuCalls).toBe(1)

  const retried = await publish.retryFailedPublishPackage('task-retry')
  expect(retried?.status).toBe('pending')
  expect(douyinCalls).toBe(1)
  expect(xiaohongshuCalls).toBe(2)
  expect(retried?.platforms.douyin).toMatchObject({
    status: 'succeeded',
    url: 'https://example.com/douyin'
  })
  expect(retried?.platforms.xiaohongshu).toMatchObject({
    status: 'succeeded',
    url: 'https://example.com/xhs',
    message: '重试成功'
  })

  expect(await publish.retryFailedPublishPackage('task-retry')).toBeNull()
  expect(douyinCalls).toBe(1)
  expect(xiaohongshuCalls).toBe(2)
})

test('发布目标媒体默认沿用成片，传入切片时注入 RPA 通道', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'podcast_master.mp3')
  const clipPath = path.join(taskDir, 'clips', '01_高光片段1.mp4')
  fs.mkdirSync(path.dirname(clipPath), { recursive: true })
  fs.writeFileSync(mediaPath, 'master')
  fs.writeFileSync(clipPath, 'clip')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-target-media',
    task: 'target media',
    status: 'confirmed',
    source: mediaPath,
    clips: [{ index: 1, title: '高光片段1', start: 0, end: 20 }],
    copy: {
      douyin: { title: '抖音标题', body: '抖音正文', tags: '', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
      shipinhao: { title: '视频号标题', body: '视频号正文', tags: '', cover: '' },
      fuwuhao: { title: '服务号标题', body: '服务号正文', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()
  const inputs: Array<{ platform: string; publishMediaPath?: string; packageMediaPath: string }> = []
  for (const platform of ['douyin', 'xiaohongshu', 'shipinhao', 'fuwuhao'] as const) {
    publish.registerPublishAdapter(platform, {
      publish: async (input) => {
        inputs.push({
          platform,
          publishMediaPath: input.publishMediaPath,
          packageMediaPath: input.package.mediaPath
        })
        return { message: 'ok' }
      }
    })
  }

  await publish.publishPackage('task-target-media', ['douyin', 'xiaohongshu', 'shipinhao'])
  expect(inputs.map((item) => item.publishMediaPath))
    .toEqual([mediaPath, mediaPath, mediaPath])

  inputs.length = 0
  await publish.publishPackage('task-target-media', ['douyin', 'xiaohongshu', 'shipinhao'], clipPath)
  expect(inputs.map((item) => item.publishMediaPath))
    .toEqual([clipPath, clipPath, clipPath])

  inputs.length = 0
  await publish.publishPackage('task-target-media', ['fuwuhao'], clipPath)
  expect(inputs[0]).toMatchObject({
    platform: 'fuwuhao',
    publishMediaPath: undefined,
    packageMediaPath: mediaPath
  })
})

test('发布目标媒体路径非法时拦截且不改变状态', async () => {
  const taskDir = path.join(workspace, 'output', '2026-12-14-demo')
  const mediaPath = path.join(taskDir, 'podcast_master.mp3')
  const outsidePath = path.join(workspace, 'outside.mp4')
  const audioClipPath = path.join(taskDir, '01_高光片段1.mp3')
  fs.writeFileSync(mediaPath, 'master')
  fs.writeFileSync(outsidePath, 'outside')
  fs.writeFileSync(audioClipPath, 'audio')
  fs.writeFileSync(path.join(taskDir, 'manifest.json'), JSON.stringify({
    taskId: 'task-invalid-media',
    task: 'invalid media',
    status: 'confirmed',
    source: mediaPath,
    copy: {
      douyin: { title: '抖音标题', body: '抖音正文', tags: '', cover: '' },
      xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
      shipinhao: { title: '视频号标题', body: '视频号正文', tags: '', cover: '' },
      fuwuhao: { title: '服务号标题', body: '服务号正文', tags: '', cover: '' }
    },
    confirmedAt: '2026-12-14T00:00:00.000Z'
  }))

  const publish = await loadPublish()
  publish.scanPublishPackages()
  let calls = 0
  publish.registerPublishAdapter('douyin', {
    publish: async () => {
      calls += 1
      return { message: 'ok' }
    }
  })

  await expect(publish.publishPackage('task-invalid-media', ['douyin'], outsidePath))
    .rejects.toThrow('发布媒体必须位于当前发布包目录内')
  await expect(publish.publishPackage('task-invalid-media', ['douyin'], path.join(taskDir, 'missing.mp4')))
    .rejects.toThrow('发布媒体文件不存在')
  await expect(publish.publishPackage('task-invalid-media', ['douyin'], audioClipPath))
    .rejects.toThrow('视频平台发布媒体必须是 .mp4 切片')
  expect(calls).toBe(0)

  const result = publish.listPublishPackages().find((item) => item.id === 'task-invalid-media')
  expect(result?.status).toBe('pending')
  expect(result?.platforms.douyin.status).toBe('pending')
})
