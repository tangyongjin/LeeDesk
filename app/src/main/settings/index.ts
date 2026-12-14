import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type { AppSettings, AppSettingsInfo } from '../../shared/types'

const DEFAULT_SETTINGS: AppSettings = {
  notificationsEnabled: true,
  openAtLogin: true
}

function getSettingsFile(): string {
  if (process.env['WB_ROOT']) {
    return path.join(process.env['WB_ROOT'], 'config', 'settings.json')
  }
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'workbench', 'config', 'settings.json')
    : path.join(path.resolve(app.getAppPath(), '..'), 'workbench', 'config', 'settings.json')
}

function normalize(input: unknown): AppSettings {
  const value = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>
  return {
    notificationsEnabled: typeof value.notificationsEnabled === 'boolean'
      ? value.notificationsEnabled
      : DEFAULT_SETTINGS.notificationsEnabled,
    openAtLogin: typeof value.openAtLogin === 'boolean'
      ? value.openAtLogin
      : DEFAULT_SETTINGS.openAtLogin
  }
}

function save(settings: AppSettings): void {
  const file = getSettingsFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tempPath = `${file}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`
  fs.writeFileSync(tempPath, JSON.stringify(settings, null, 2), 'utf8')
  fs.renameSync(tempPath, file)
}

export function getSettings(): AppSettings {
  try {
    return normalize(JSON.parse(fs.readFileSync(getSettingsFile(), 'utf8')))
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}

export function getSettingsInfo(): AppSettingsInfo {
  return {
    settingsFile: getSettingsFile(),
    settings: getSettings()
  }
}

export function updateSettings(patch: Partial<AppSettings>): AppSettingsInfo {
  const current = getSettings()
  const next: AppSettings = {
    notificationsEnabled: typeof patch.notificationsEnabled === 'boolean'
      ? patch.notificationsEnabled
      : current.notificationsEnabled,
    openAtLogin: typeof patch.openAtLogin === 'boolean'
      ? patch.openAtLogin
      : current.openAtLogin
  }
  save(next)
  return getSettingsInfo()
}

export function resetSettingsForTests(): void {
  try {
    fs.rmSync(getSettingsFile(), { force: true })
  } catch {
    // 测试目录可能已经清理。
  }
}
