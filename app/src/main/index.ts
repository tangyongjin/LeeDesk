import { app, BrowserWindow, Menu, nativeImage, net, protocol, Tray } from 'electron'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { registerIpc } from './ipc'
import { getSettings } from './settings'
import { setNotificationActivationHandler } from './notifications'
import { getWorkspaceInfo, setTasksChangedHandler, startInboxWatcher, stopInboxWatcher } from './workbench'
import { registerCommentSender } from './analytics'
import { createBrowserCommentSender } from './comments/adapters/browser'
import { registerPublishAdapter } from './publish'
import { createWeChatCommentSender, createWeChatServiceAdapter } from './publish/adapters/wechat'
import {
  createDouyinRpaAdapter,
  createShipinhaoRpaAdapter,
  createXiaohongshuRpaAdapter,
  closeRpaLoginSessions
} from './publish/adapters/rpa'

// LeeDesk 的运行数据、平台配置和登录态统一落在项目根目录 workbench/。
// 必须在任何模块第一次解析工作区前设置；显式设置 WB_ROOT 的测试环境不会被覆盖。
if (!process.env['WB_ROOT']) {
  process.env['WB_ROOT'] = app.isPackaged
    ? path.join(app.getPath('userData'), 'workbench')
    : path.join(path.resolve(app.getAppPath(), '..'), 'workbench')
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'asset',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true
    }
  }
])

// LeeDesk 的 JSON 工作区和平台专属 RPA profile 不允许多实例并发访问；
// 未拿到锁的进程直接退出，由第一实例负责唤起既有窗口。
const hasSingleInstanceLock = app.requestSingleInstanceLock()
if (!hasSingleInstanceLock) {
  app.quit()
}

function showPrimaryWindow(): void {
  const primary = BrowserWindow.getAllWindows()[0]
  if (!primary) return
  if (primary.isMinimized()) primary.restore()
  primary.show()
  primary.focus()
}

function registerAssetProtocol(): void {
  protocol.handle('asset', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'local') {
      return new Response('Not found', { status: 404 })
    }

    const filePath = decodeURIComponent(url.pathname.slice(1))
    return net.fetch(pathToFileURL(filePath).toString())
  })
}

let tray: Tray | null = null
let quitting = false

function updateTrayBadge(): void {
  const info = getWorkspaceInfo()
  const title = `⏳${info.runningCount} ✓${info.readyCount}`
  tray?.setTitle(title)
  tray?.setToolTip(`LeeDesk · 运行中 ${info.runningCount} · 待确认 ${info.readyCount}`)
  if (process.platform === 'darwin') {
    app.dock?.setBadge(info.readyCount > 0 ? String(info.readyCount) : '')
  }
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 1000,
    minHeight: 680,
    title: 'LeeDesk 自媒体工作台',
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js')
    }
  })

  if (process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  win.on('close', (event) => {
    if (process.platform !== 'darwin' || quitting) return
    event.preventDefault()
    win.hide()
  })

  win.on('closed', () => {
    tray?.destroy()
  })

  updateTrayBadge()
  return win
}

if (hasSingleInstanceLock) {
  app.on('second-instance', showPrimaryWindow)

  app.whenReady().then(() => {
    registerAssetProtocol()
    registerPublishAdapter('douyin', createDouyinRpaAdapter())
    registerPublishAdapter('xiaohongshu', createXiaohongshuRpaAdapter())
    registerPublishAdapter('shipinhao', createShipinhaoRpaAdapter())
    registerPublishAdapter('fuwuhao', createWeChatServiceAdapter())
    registerCommentSender('douyin', createBrowserCommentSender('douyin'))
    registerCommentSender('xiaohongshu', createBrowserCommentSender('xiaohongshu'))
    registerCommentSender('shipinhao', createBrowserCommentSender('shipinhao'))
    registerCommentSender('fuwuhao', createWeChatCommentSender())
    registerIpc()
    setNotificationActivationHandler((notification) => {
      showPrimaryWindow()
      const primary = BrowserWindow.getAllWindows()[0]
      if (primary && !primary.isDestroyed()) {
        primary.webContents.send('app:notification-activated', notification)
      }
    })
    const win = createWindow()
    const trayIcon = nativeImage.createFromDataURL(
      'data:image/svg+xml;base64,' + Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><rect width="18" height="18" rx="5" fill="#4f46e5"/><text x="9" y="13" text-anchor="middle" font-size="11" fill="#fff">L</text></svg>'
      ).toString('base64')
    )
    tray = new Tray(trayIcon)
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: '打开 LeeDesk', click: () => win?.show() },
      { label: '退出', click: () => app.quit() }
    ]))
    tray.on('click', () => win?.show())
    setTasksChangedHandler(updateTrayBadge)
    startInboxWatcher()
    updateTrayBadge()
    app.setLoginItemSettings({ openAtLogin: getSettings().openAtLogin })
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow()
      else showPrimaryWindow()
    })
  })
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

let quitCleanupStarted = false

app.on('before-quit', (event) => {
  if (quitCleanupStarted) return
  event.preventDefault()
  quitCleanupStarted = true
  quitting = true
  stopInboxWatcher()

  void Promise.race([
    closeRpaLoginSessions().catch(() => undefined),
    new Promise<void>((resolve) => {
      setTimeout(resolve, 5_000)
    })
  ]).finally(() => {
    app.quit()
  })
})
