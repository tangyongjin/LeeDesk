import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const engine = vi.hoisted(() => ({
  spawn: vi.fn()
}))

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
  BrowserWindow: {
    getAllWindows: () => []
  },
  Notification: Object.assign(function Notification() {}, {
    isSupported: () => false
  })
}))

vi.mock('node:child_process', () => ({
  spawn: engine.spawn
}))

function makeChild() {
  const child = new EventEmitter() as EventEmitter & {
    stdout: EventEmitter
    stderr: EventEmitter
  }
  child.stdout = new EventEmitter()
  child.stderr = new EventEmitter()
  queueMicrotask(() => child.emit('close', 0))
  return child
}

let root = ''
let workspace = ''

async function loadWorkbench() {
  vi.resetModules()
  process.env.WB_ROOT = workspace
  electronPaths.appPath = path.join(root, 'app')
  electronPaths.userData = path.join(root, 'userdata')
  return await import('../src/main/workbench/index')
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-workbench-'))
  workspace = path.join(root, 'workbench')
  fs.mkdirSync(path.join(workspace, 'inbox'), { recursive: true })
  engine.spawn.mockReset()
  engine.spawn.mockImplementation(() => makeChild())
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('工作台 inbox、外部素材、确认与忽略非媒体文件流程', async () => {
  const inboxPath = path.join(workspace, 'inbox', 'inbox-video.mp4')
  fs.writeFileSync(inboxPath, 'video')
  const outsidePath = path.join(root, 'outside-audio.mp3')
  fs.writeFileSync(outsidePath, 'audio')

  const workbench = await loadWorkbench()
  const videoTask = workbench.createTask(inboxPath)
  expect(videoTask).not.toBeNull()
  if (!videoTask) throw new Error('视频任务创建失败')

  expect(fs.existsSync(inboxPath)).toBe(false)
  expect(fs.existsSync(videoTask.sourcePath)).toBe(true)
  expect(videoTask.sourcePath).toBe(path.join(videoTask.dir, 'inbox-video.mp4'))

  // 音频任务会连续调用转写与正片引擎；外部文件应复制而不是移动。
  const audioTask = workbench.createTask(outsidePath)
  expect(audioTask).not.toBeNull()
  expect(fs.existsSync(outsidePath)).toBe(true)
  if (!audioTask) throw new Error('音频任务创建失败')
  expect(fs.existsSync(audioTask.sourcePath)).toBe(true)

  await vi.waitFor(() => {
    expect(videoTask.status).toBe('ready')
    expect(audioTask.status).toBe('ready')
  })
  expect(videoTask.steps.transcribe.status).toBe('done')
  expect(videoTask.steps.master.status).toBe('skipped')
  expect(audioTask.steps.transcribe.status).toBe('done')
  expect(audioTask.steps.master.status).toBe('done')
  expect(audioTask.masterPath).toBe(path.join(audioTask.dir, 'podcast_master.mp3'))
  expect(engine.spawn).toHaveBeenCalledTimes(3)

  const tasksFile = path.join(workspace, 'tasks.json')
  const persisted = JSON.parse(fs.readFileSync(tasksFile, 'utf8')) as unknown[]
  expect(persisted).toHaveLength(2)

  workbench.confirmTask(videoTask)
  expect(fs.existsSync(path.join(videoTask.dir, 'manifest.json'))).toBe(true)
  expect(workbench.listTasks().map((task) => task.id)).toEqual([audioTask.id])
  expect(JSON.parse(fs.readFileSync(tasksFile, 'utf8')) as unknown[]).toHaveLength(1)

  const manifest = JSON.parse(
    fs.readFileSync(path.join(videoTask.dir, 'manifest.json'), 'utf8')
  ) as { task: string; status: string; source: string }
  expect(manifest).toMatchObject({
    task: 'inbox-video',
    status: 'confirmed',
    source: videoTask.sourcePath
  })

  const notesPath = path.join(workspace, 'inbox', 'notes.txt')
  fs.writeFileSync(notesPath, 'text')
  expect(workbench.listInbox()).toEqual([
    expect.objectContaining({
      name: 'notes.txt',
      path: notesPath,
      recognized: false,
      hasVideo: false
    })
  ])
  expect(workbench.scanInbox()).toEqual([])
  expect(fs.existsSync(notesPath)).toBe(true)
})

test('损坏 tasks.json 会先备份并从空状态恢复', async () => {
  const tasksFile = path.join(workspace, 'tasks.json')
  fs.writeFileSync(tasksFile, '{bad json')

  const workbench = await loadWorkbench()
  workbench.loadTasks()

  expect(fs.existsSync(tasksFile)).toBe(false)
  const backupName = fs.readdirSync(workspace).find((name) => name.startsWith('tasks.json.corrupt-'))
  expect(backupName).toBeDefined()
  expect(fs.readFileSync(path.join(workspace, backupName!), 'utf8')).toBe('{bad json')
  expect(workbench.listTasks()).toEqual([])
})

test('tasks.json 写入使用临时文件且正常持久化后无临时残留', async () => {
  const outsidePath = path.join(root, 'atomic-source.mp4')
  fs.writeFileSync(outsidePath, 'video')
  const writeSpy = vi.spyOn(fs, 'writeFileSync')

  const workbench = await loadWorkbench()
  const task = workbench.createTask(outsidePath)
  expect(task).not.toBeNull()
  if (!task) throw new Error('原子保存测试任务创建失败')

  const taskWriteCalls = writeSpy.mock.calls.filter(([target]) => {
    return typeof target === 'string' && target.startsWith(`${workspace}/tasks.json`)
  })
  expect(taskWriteCalls.length).toBeGreaterThan(0)
  for (const [target] of taskWriteCalls) {
    expect(String(target)).toMatch(/\/tasks\.json\.tmp-\d+-[0-9a-f-]+$/)
  }
  expect(fs.existsSync(path.join(workspace, 'tasks.json'))).toBe(true)
  expect(fs.readdirSync(workspace).some((name) => name.startsWith('tasks.json.tmp-'))).toBe(false)

  writeSpy.mockRestore()
})

test('inbox 文件事件稳定后自动创建任务且忽略非媒体文件', async () => {
  const workbench = await loadWorkbench()

  let inboxListener: ((event: string, filename?: string | null) => void) | null = null
  const fakeWatcher = { close: vi.fn() } as unknown as fs.FSWatcher
  const watchSpy = vi.spyOn(fs, 'watch').mockImplementation(((_root: fs.PathLike, _options: unknown, listener: unknown) => {
    inboxListener = listener as (event: string, filename?: string | null) => void
    return fakeWatcher
  }) as unknown as typeof fs.watch)

  workbench.startInboxWatcher()
  expect(fs.watch).toHaveBeenCalledWith(
    path.join(workspace, 'inbox'),
    { persistent: false },
    expect.any(Function)
  )

  fs.writeFileSync(path.join(workspace, 'inbox', 'notes.txt'), 'text')
  inboxListener?.('rename', 'notes.txt')
  fs.writeFileSync(path.join(workspace, 'inbox', 'auto-video.mp4'), 'video')
  inboxListener?.('rename', 'auto-video.mp4')
  inboxListener?.('rename', 'auto-video.mp4')

  await vi.waitFor(() => {
    expect(workbench.listTasks()).toHaveLength(1)
  })
  const task = workbench.listTasks()[0]
  expect(task.name).toBe('auto-video')
  expect(task.sourcePath).toBe(path.join(task.dir, 'auto-video.mp4'))
  expect(engine.spawn).toHaveBeenCalledTimes(1)
  expect(fs.existsSync(path.join(workspace, 'inbox', 'notes.txt'))).toBe(true)
  expect(fs.existsSync(path.join(workspace, 'inbox', 'auto-video.mp4'))).toBe(false)

  workbench.stopInboxWatcher()
  expect(fakeWatcher.close).toHaveBeenCalledTimes(1)

  fs.writeFileSync(path.join(workspace, 'inbox', 'after-stop.mp4'), 'video')
  inboxListener?.('rename', 'after-stop.mp4')
  await new Promise((resolve) => setTimeout(resolve, 360))
  expect(workbench.listTasks()).toHaveLength(1)
  expect(fs.existsSync(path.join(workspace, 'inbox', 'after-stop.mp4'))).toBe(true)
  watchSpy.mockRestore()
})

test('失败任务按失败步骤一键重试且成功后恢复', async () => {
  const outsidePath = path.join(root, 'retry-video.mp4')
  fs.writeFileSync(outsidePath, 'video')
  const workbench = await loadWorkbench()
  const task = workbench.createTask(outsidePath)
  expect(task).not.toBeNull()
  if (!task) throw new Error('重试测试任务创建失败')

  await vi.waitFor(() => expect(task.status).toBe('ready'))
  const spawnCountAfterCreate = engine.spawn.mock.calls.length

  task.status = 'failed'
  task.steps.transcribe = { status: 'failed', log: 'mock transcribe failed' }
  expect(workbench.retryTask(task)).toBe(true)
  expect(task.status).toBe('running')

  await vi.waitFor(() => {
    expect(task.status).toBe('ready')
    expect(task.steps.transcribe.status).toBe('done')
  })
  expect(engine.spawn).toHaveBeenCalledTimes(spawnCountAfterCreate + 1)
  expect(engine.spawn.mock.calls.at(-1)?.[1]).toContain('wb_transcribe.py')

  // 已就绪任务不应被误触发。
  expect(workbench.retryTask(task)).toBe(false)
  expect(engine.spawn).toHaveBeenCalledTimes(spawnCountAfterCreate + 1)
})

test('切片失败重试保留人工切片并只重跑切片', async () => {
  const outsidePath = path.join(root, 'retry-clips.mp4')
  fs.writeFileSync(outsidePath, 'video')
  const workbench = await loadWorkbench()
  const task = workbench.createTask(outsidePath)
  expect(task).not.toBeNull()
  if (!task) throw new Error('切片重试测试任务创建失败')

  await vi.waitFor(() => expect(task.status).toBe('ready'))
  const clips = [{
    index: 1,
    title: '人工高光',
    start: 0,
    end: 30,
    reason: '保留人工修改'
  }]
  task.clips = clips
  task.status = 'failed'
  task.steps.clips = { status: 'failed', log: 'mock clips failed' }

  expect(workbench.retryTask(task)).toBe(true)
  await vi.waitFor(() => {
    expect(task.status).toBe('ready')
    expect(task.steps.clips.status).toBe('done')
  })
  expect(task.clips).toEqual(clips)
  expect(engine.spawn.mock.calls.at(-1)?.[1]).toContain('wb_slice.py')
})

test('切片重试失败时任务回到失败状态', async () => {
  const outsidePath = path.join(root, 'retry-fail.mp4')
  fs.writeFileSync(outsidePath, 'video')
  const workbench = await loadWorkbench()
  const task = workbench.createTask(outsidePath)
  expect(task).not.toBeNull()
  if (!task) throw new Error('失败重试测试任务创建失败')

  await vi.waitFor(() => expect(task.status).toBe('ready'))
  task.clips = [{ index: 1, title: '高光', start: 0, end: 30, reason: '' }]
  task.status = 'failed'
  task.steps.clips = { status: 'failed', log: 'old failure' }

  engine.spawn.mockImplementation(() => {
    const child = makeChild()
    queueMicrotask(() => {
      child.stderr.emit('data', 'mock retry failure')
      child.emit('close', 1)
    })
    return child
  })

  expect(workbench.retryTask(task)).toBe(true)
  await vi.waitFor(() => {
    expect(task.status).toBe('failed')
    expect(task.steps.clips.status).toBe('failed')
  })
  expect(task.steps.clips.log).toContain('mock retry failure')
})
