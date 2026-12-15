import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { PublishPackage, WorkbenchTask } from '../src/shared/types'

const notificationMock = vi.hoisted(() => {
  const show = vi.fn()
  const on = vi.fn()
  const ctor = vi.fn().mockImplementation(() => ({ show, on }))
  const electronCtor = Object.assign(ctor, { isSupported: () => true })
  return { show, on, ctor, electronCtor }
})

vi.mock('electron', () => ({
  Notification: notificationMock.electronCtor
}))

let root = ''
let workspace = ''

async function loadModules() {
  vi.resetModules()
  process.env.WB_ROOT = workspace
  const settings = await import('../src/main/settings')
  const notifications = await import('../src/main/notifications')
  return { settings, notifications }
}

const task = { id: 'task-1', name: 'demo' } as WorkbenchTask

const publishPackage = {
  id: 'task-1',
  name: 'demo',
  status: 'succeeded',
  platforms: {
    douyin: { channel: 'browser_rpa', status: 'succeeded' },
    xiaohongshu: { channel: 'browser_rpa', status: 'succeeded' },
    shipinhao: { channel: 'browser_rpa', status: 'succeeded' },
    fuwuhao: { channel: 'wechat_service_api', status: 'succeeded' }
  }
} as unknown as PublishPackage

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-notifications-'))
  workspace = path.join(root, 'workbench')
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  notificationMock.ctor.mockClear()
  notificationMock.show.mockClear()
  notificationMock.on.mockClear()
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('通知开启时发送任务与发布简要通知', async () => {
  const { notifications } = await loadModules()
  expect(notifications.notifyTaskReady(task)).toBe(true)
  expect(notificationMock.on).toHaveBeenCalledWith('click', expect.any(Function))
  expect(notificationMock.ctor).toHaveBeenCalledWith({
    title: 'LeeDesk 待确认',
    body: 'demo 已完成处理，请在工作台确认切片与文案'
  })
  expect(notifications.buildTaskReadyNotification(task).target).toEqual({ type: 'task', id: task.id })
  expect(notifications.buildTaskFailedNotification(task, '转写').target).toEqual({ type: 'task', id: task.id })
  expect(notifications.buildPublishNotification(publishPackage).target).toEqual({ type: 'publish', id: publishPackage.id })
  expect(notificationMock.show).toHaveBeenCalledTimes(1)

  const partial = {
    ...publishPackage,
    status: 'failed',
    platforms: {
      douyin: { status: 'succeeded' },
      xiaohongshu: { status: 'failed' },
      shipinhao: { status: 'succeeded' },
      fuwuhao: { status: 'failed' }
    }
  } as unknown as PublishPackage
  const message = notifications.buildPublishNotification(partial)
  expect(message.kind).toBe('publish-result')
  expect(message.title).toBe('LeeDesk 发布结果')
  expect(message.body).toBe('demo · 2 个平台成功，2 个平台失败')
  expect(notifications.notifyPublishResult(publishPackage)).toBe(true)
  expect(notificationMock.show).toHaveBeenCalledTimes(2)
})

test('通知关闭时不调用系统通知', async () => {
  const { settings, notifications } = await loadModules()
  settings.updateSettings({ notificationsEnabled: false })
  expect(notifications.notifyTaskReady(task)).toBe(false)
  expect(notifications.notifyPublishResult(publishPackage)).toBe(false)
  expect(notificationMock.ctor).not.toHaveBeenCalled()
  expect(notificationMock.show).not.toHaveBeenCalled()
})

test('系统不支持通知时安全跳过', async () => {
  const { notifications } = await loadModules()
  notificationMock.electronCtor.isSupported = () => false
  expect(notifications.notifyTaskReady(task)).toBe(false)
  notificationMock.electronCtor.isSupported = () => true
})

test('点击通知时调用窗口恢复回调', async () => {
  const { notifications } = await loadModules()
  const activate = vi.fn()
  notifications.setNotificationActivationHandler(activate)

  expect(notifications.notifyTaskReady(task)).toBe(true)
  expect(notificationMock.on).toHaveBeenCalledWith('click', expect.any(Function))
  const clickHandler = notificationMock.on.mock.calls[0]?.[1] as () => void

  clickHandler()
  expect(activate).toHaveBeenCalledWith({
    kind: 'task-ready',
    title: 'LeeDesk 待确认',
    body: 'demo 已完成处理，请在工作台确认切片与文案',
    target: { type: 'task', id: task.id }
  })
})

test('任务失败通知携带关键原因', async () => {
  const { notifications } = await loadModules()
  const failedTask = {
    id: 'task-2',
    name: 'demo',
    steps: {
      transcribe: { status: 'failed', log: '[mp3 @ 0x1] Invalid data found when processing input' },
      master: { status: 'pending' },
      clips: { status: 'pending' },
      drafts: { status: 'pending' }
    }
  } as unknown as WorkbenchTask

  expect(notifications.notifyTaskFailed(failedTask, '转写')).toBe(true)
  expect(notificationMock.ctor).toHaveBeenCalledWith(expect.objectContaining({
    title: 'LeeDesk 处理失败',
    body: 'demo · 转写，原因：Invalid data found when processing input'
  }))
})
