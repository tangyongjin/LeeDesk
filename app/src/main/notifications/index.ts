import { Notification } from 'electron'
import type { AppNotification, PublishPackage, WorkbenchTask } from '../../shared/types'
import { taskFailureReasons } from '../../shared/failure'
import { publishFailureReasons } from '../../shared/publish-failure'
import { getSettings } from '../settings'

let activationHandler: ((notification: AppNotification) => void) | null = null

export function setNotificationActivationHandler(
  handler: ((notification: AppNotification) => void) | null
): void {
  activationHandler = handler
}

export function buildTaskReadyNotification(task: WorkbenchTask): AppNotification {
  return {
    kind: 'task-ready',
    title: 'LeeDesk 待确认',
    body: `${task.name} 已完成处理，请在工作台确认切片与文案`,
    target: { type: 'task', id: task.id }
  }
}

export function buildTaskFailedNotification(task: WorkbenchTask, label: string): AppNotification {
  const reason = taskFailureReasons(task)[0]?.reason
  return {
    kind: 'task-failed',
    title: 'LeeDesk 处理失败',
    body: reason
      ? `${task.name} · ${label}，原因：${reason}`
      : `${task.name} · ${label}，请查看可定位原因`,
    target: { type: 'task', id: task.id }
  }
}

export function buildPublishNotification(pkg: PublishPackage): AppNotification {
  const states = Object.values(pkg.platforms)
  const succeeded = states.filter((item) => item.status === 'succeeded').length
  const failures = publishFailureReasons(pkg)
  const partial = succeeded > 0 && failures.length > 0
  const title = partial
    ? 'LeeDesk 发布结果'
    : pkg.status === 'succeeded'
      ? 'LeeDesk 发布完成'
      : 'LeeDesk 发布失败'

  let body = `${pkg.name} · 发布失败，请查看失败原因`
  if (pkg.status === 'succeeded') {
    body = `${pkg.name} · 发布成功`
  } else if (failures.length > 0) {
    const labels = failures.map((item) => item.label).join('/')
    const reason = failures[0]?.reason
    body = partial
      ? `${pkg.name} · ${succeeded} 个平台成功，${labels}失败，原因：${reason}`
      : `${pkg.name} · ${labels}失败，原因：${reason}`
  }

  return {
    kind: 'publish-result',
    title,
    body,
    target: { type: 'publish', id: pkg.id }
  }
}

export function showDesktopNotification(notification: AppNotification): boolean {
  const supported = Notification.isSupported?.() ?? false
  if (!getSettings().notificationsEnabled || !supported) return false
  const nativeNotification = new Notification({ title: notification.title, body: notification.body })
  nativeNotification.on('click', () => {
    activationHandler?.(notification)
  })
  nativeNotification.show()
  return true
}

export function notifyTaskReady(task: WorkbenchTask): boolean {
  return showDesktopNotification(buildTaskReadyNotification(task))
}

export function notifyTaskFailed(task: WorkbenchTask, label: string): boolean {
  return showDesktopNotification(buildTaskFailedNotification(task, label))
}

export function notifyPublishResult(pkg: PublishPackage): boolean {
  return showDesktopNotification(buildPublishNotification(pkg))
}
