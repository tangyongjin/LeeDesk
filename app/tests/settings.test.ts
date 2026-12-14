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
  }
}))

let root = ''
let workspace = ''

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-settings-'))
  workspace = path.join(root, 'workbench')
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  process.env.WB_ROOT = workspace
  electronPaths.appPath = path.join(root, 'app')
  electronPaths.userData = path.join(root, 'userdata')
})

afterEach(() => {
  vi.resetModules()
  delete process.env.WB_ROOT
  fs.rmSync(root, { recursive: true, force: true })
})

test('使用默认设置并持久化开关修改', async () => {
  const settings = await import('../src/main/settings')
  const initial = settings.getSettingsInfo()
  expect(initial.settings).toEqual({
    notificationsEnabled: true,
    openAtLogin: true
  })
  expect(initial.settingsFile).toBe(path.join(workspace, 'config', 'settings.json'))
  expect(fs.existsSync(initial.settingsFile)).toBe(false)

  const updated = settings.updateSettings({
    notificationsEnabled: false,
    openAtLogin: false
  })
  expect(updated.settings.notificationsEnabled).toBe(false)
  expect(updated.settings.openAtLogin).toBe(false)
  expect(fs.existsSync(updated.settingsFile)).toBe(true)

  const persisted = JSON.parse(fs.readFileSync(updated.settingsFile, 'utf8')) as {
    notificationsEnabled: boolean
    openAtLogin: boolean
  }
  expect(persisted).toEqual({ notificationsEnabled: false, openAtLogin: false })
  expect(settings.getSettings()).toEqual(persisted)
})

test('损坏设置安全回落到默认值', async () => {
  const file = path.join(workspace, 'config', 'settings.json')
  fs.writeFileSync(file, '{bad json')
  const settings = await import('../src/main/settings')
  expect(settings.getSettings()).toEqual({
    notificationsEnabled: true,
    openAtLogin: true
  })
})
