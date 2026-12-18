import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {
  PublishPackage,
  PublishStatus,
  WbClip,
  WbCopy,
  WbPlatform
} from '../../shared/types'
import { emptyWbCopy } from '../../shared/types'
import { getWeChatConfig } from './adapters/wechat'
import { selectedPlatformCopyIssues } from '../../shared/workbench-copy'
import { rpaProfileExists } from './adapters/rpa'
import { notifyPublishResult } from '../notifications'

const PLATFORMS: WbPlatform[] = ['douyin', 'xiaohongshu', 'shipinhao', 'fuwuhao']

export interface PublishAdapterResult {
  url?: string
  message?: string
}

export interface PublishAdapterInput {
  package: PublishPackage
  platform: WbPlatform
  publishMediaPath?: string
}

export interface PublishAdapter {
  publish(input: PublishAdapterInput): Promise<PublishAdapterResult>
}

interface ConfirmedManifest {
  taskId?: string
  task?: string
  status?: string
  source?: string
  dir?: string
  transcript?: string
  master?: string
  clips?: WbClip[]
  copy?: WbCopy
  confirmedAt?: string
}

interface ChannelAdapterResult {
  status: PublishStatus
  url?: string
  message?: string
}

const adapters = new Map<WbPlatform, PublishAdapter>()

function getWorkspace(): string {
  if (process.env['WB_ROOT']) return process.env['WB_ROOT']
  return app.isPackaged
    ? path.join(app.getPath('userData'), 'workbench')
    : path.join(path.resolve(app.getAppPath(), '..'), 'workbench')
}

function getPackagesFile(): string {
  return path.join(getWorkspace(), 'publish', 'packages.json')
}

function emptyCopy(): WbCopy {
  return JSON.parse(JSON.stringify(emptyWbCopy)) as WbCopy
}

function normalizeCopy(copy?: Partial<WbCopy>): WbCopy {
  const result = emptyCopy()
  for (const platform of PLATFORMS) {
    result[platform] = { ...result[platform], ...copy?.[platform] }
  }
  return result
}

function normalizePlatforms(
  source: Record<WbPlatform, PublishPackage['platforms'][WbPlatform]> | undefined
): PublishPackage['platforms'] {
  const states: Partial<Record<WbPlatform, PublishPackage['platforms'][WbPlatform]>> = source ?? {}
  return Object.fromEntries(PLATFORMS.map((platform) => {
    const state = states[platform]
    return [platform, {
      channel: state?.channel ?? (platform === 'fuwuhao' ? 'wechat_service_api' : 'browser_rpa'),
      status: state?.status ?? 'pending',
      url: state?.url,
      message: state?.message,
      startedAt: state?.startedAt,
      completedAt: state?.completedAt
    }]
  })) as PublishPackage['platforms']
}

function readPackages(): PublishPackage[] {
  const file = getPackagesFile()
  if (!fs.existsSync(file)) return []
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
    return Array.isArray(parsed) ? parsed as PublishPackage[] : []
  } catch {
    return []
  }
}

function persist(packages: PublishPackage[]): void {
  const file = getPackagesFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tempPath = `${file}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`
  fs.writeFileSync(tempPath, JSON.stringify(packages, null, 2), 'utf8')
  fs.renameSync(tempPath, file)
}

let packages = readPackages()

function save(): void {
  persist(packages)
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function aggregateStatus(package_: PublishPackage): PublishStatus {
  const statuses = PLATFORMS.map((platform) => package_.platforms[platform].status)
  if (statuses.includes('running')) return 'running'
  if (statuses.includes('failed')) return 'failed'
  if (statuses.includes('pending')) return 'pending'
  return 'succeeded'
}

function attachRenderedClipFiles(package_: PublishPackage): PublishPackage {
  const clipsDir = path.join(package_.dir, 'clips')
  if (!fs.existsSync(clipsDir)) return package_
  const files = fs.readdirSync(clipsDir)
  return {
    ...package_,
    clips: package_.clips.map((clip) => {
      if (clip.file) return clip
      const prefix = `${String(clip.index).padStart(2, '0')}_`
      const file = files.find((name) => name.startsWith(prefix) && name.endsWith('.mp4'))
      return file ? { ...clip, file: path.join(clipsDir, file) } : clip
    })
  }
}

function stablePackageId(manifest: ConfirmedManifest, dirPath: string): string {
  if (manifest.taskId) return manifest.taskId
  return crypto.createHash('sha256').update(path.resolve(dirPath)).digest('hex').slice(0, 24)
}

export function scanPublishPackages(): PublishPackage[] {
  const outputRoot = path.join(getWorkspace(), 'output')
  if (!fs.existsSync(outputRoot)) {
    packages = []
    save()
    return clone(packages)
  }

  let changed = false
  const seenIds = new Set<string>()

  for (const entry of fs.readdirSync(outputRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const dirPath = path.join(outputRoot, entry.name)
    const manifestPath = path.join(dirPath, 'manifest.json')
    if (!fs.existsSync(manifestPath)) continue

    let manifest: ConfirmedManifest
    try {
      manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as ConfirmedManifest
    } catch {
      continue
    }

    if (manifest.status !== 'confirmed') continue
    const mediaPath = manifest.master ?? manifest.source
    if (!mediaPath || !fs.existsSync(mediaPath)) continue

    const id = stablePackageId(manifest, dirPath)
    if (seenIds.has(id)) continue
    seenIds.add(id)

    const now = new Date().toISOString()
    const existing = packages.find((item) => item.id === id)
    const package_: PublishPackage = {
      id,
      taskId: manifest.taskId,
      name: manifest.task ?? entry.name,
      dir: dirPath,
      mediaPath,
      mediaType: manifest.master ? 'master' : 'source',
      transcriptPath: manifest.transcript,
      clips: Array.isArray(manifest.clips) ? manifest.clips : [],
      copy: normalizeCopy(manifest.copy),
      confirmedAt: manifest.confirmedAt ?? now,
      status: existing?.status ?? 'pending',
      platforms: normalizePlatforms(existing?.platforms),
      createdAt: existing?.createdAt ?? manifest.confirmedAt ?? now,
      updatedAt: now
    }
    const attachedPackage = attachRenderedClipFiles(package_)

    if (!existing) {
      packages.push(attachedPackage)
      changed = true
    } else {
      const next = { ...existing, ...attachedPackage }
      next.platforms = normalizePlatforms(existing.platforms)
      next.status = aggregateStatus(next)
      next.updatedAt = now
      const before = JSON.stringify(existing)
      const after = JSON.stringify(next)
      if (before !== after) {
        Object.assign(existing, next)
        changed = true
      }
    }
  }

  const pruned = packages.filter((item) => seenIds.has(item.id))
  if (pruned.length !== packages.length) changed = true
  packages = pruned
  if (changed) save()
  return clone(packages)
}

export function listPublishPackages(): PublishPackage[] {
  return clone(packages)
    .sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
    .map((item) => attachRenderedClipFiles(item))
}

export function registerPublishAdapter(platform: WbPlatform, adapter: PublishAdapter): void {
  adapters.set(platform, adapter)
}

export function clearPublishAdapters(): void {
  adapters.clear()
}

function resolvePublishMediaPath(
  package_: PublishPackage,
  targets: WbPlatform[],
  publishMediaPath?: string
): string {
  if (!publishMediaPath) return package_.mediaPath

  const packageDir = path.resolve(package_.dir)
  const resolved = path.resolve(publishMediaPath)
  const relative = path.relative(packageDir, resolved)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new Error('发布媒体必须位于当前发布包目录内')
  }
  if (!fs.existsSync(resolved) || !fs.statSync(resolved).isFile()) {
    throw new Error(`发布媒体文件不存在：${resolved}`)
  }
  if (targets.some((platform) => platform !== 'fuwuhao') && path.extname(resolved).toLowerCase() !== '.mp4') {
    throw new Error('视频平台发布媒体必须是 .mp4 切片')
  }
  return resolved
}

export async function publishPackage(
  packageId: string,
  targets: WbPlatform[],
  publishMediaPath?: string
): Promise<PublishPackage> {
  const package_ = packages.find((item) => item.id === packageId)
  if (!package_) throw new Error(`发布包不存在：${packageId}`)

  const uniqueTargets = [...new Set(targets)]
  if (uniqueTargets.length === 0) throw new Error('请至少选择一个发布平台')
  if (uniqueTargets.some((platform) => !PLATFORMS.includes(platform))) {
    throw new Error('发布平台不正确')
  }
  if (!fs.existsSync(package_.mediaPath)) {
    throw new Error(`成片文件不存在：${package_.mediaPath}`)
  }
  const resolvedPublishMediaPath = resolvePublishMediaPath(
    package_,
    uniqueTargets,
    publishMediaPath
  )

  const copyIssues = selectedPlatformCopyIssues(uniqueTargets, package_.copy)
  if (copyIssues.length > 0) {
    throw new Error(`文案未补全：${copyIssues.join('、')}`)
  }

  const now = new Date().toISOString()
  for (const platform of uniqueTargets) {
    package_.platforms[platform] = {
      ...package_.platforms[platform],
      status: 'running',
      message: undefined,
      url: undefined,
      startedAt: now,
      completedAt: undefined
    }
  }
  package_.status = aggregateStatus(package_)
  package_.updatedAt = now
  save()

  const missingAdapters = uniqueTargets.filter((platform) => !adapters.has(platform))
  if (missingAdapters.length > 0) {
    for (const platform of missingAdapters) {
      package_.platforms[platform] = {
        ...package_.platforms[platform],
        status: 'failed',
        message: '发布通道尚未接入',
        completedAt: new Date().toISOString()
      }
    }
    package_.status = aggregateStatus(package_)
    package_.updatedAt = new Date().toISOString()
    save()
    notifyPublishResult(clone(package_))
    throw new Error(`发布通道尚未接入：${missingAdapters.join(', ')}`)
  }

  const failures: string[] = []
  for (const platform of uniqueTargets) {
    const adapter = adapters.get(platform)
    if (!adapter) continue
    try {
      const result = await adapter.publish({
        package: clone(package_),
        platform,
        publishMediaPath: platform === 'fuwuhao'
          ? undefined
          : resolvedPublishMediaPath
      })
      package_.platforms[platform] = {
        ...package_.platforms[platform],
        status: 'succeeded',
        url: result.url,
        message: result.message,
        completedAt: new Date().toISOString()
      }
    } catch (error) {
      failures.push(`${platform}: ${error instanceof Error ? error.message : String(error)}`)
      package_.platforms[platform] = {
        ...package_.platforms[platform],
        status: 'failed',
        message: error instanceof Error ? error.message : String(error),
        completedAt: new Date().toISOString()
      }
    }
    package_.status = aggregateStatus(package_)
    package_.updatedAt = new Date().toISOString()
    save()
  }

  notifyPublishResult(clone(package_))
  if (failures.length > 0) throw new Error(failures.join('; '))
  return clone(package_)
}

export async function retryFailedPublishPackage(
  packageId: string,
  publishMediaPath?: string
): Promise<PublishPackage | null> {
  const package_ = packages.find((item) => item.id === packageId)
  if (!package_ || package_.status !== 'failed') return null

  const running = PLATFORMS.some((platform) =>
    package_.platforms[platform].status === 'running'
  )
  if (running) return null

  const failedTargets = PLATFORMS.filter((platform) =>
    package_.platforms[platform].status === 'failed'
  )
  if (failedTargets.length === 0) return null

  return await publishPackage(packageId, failedTargets, publishMediaPath)
}

export function getPublishWorkspaceInfo(): { workspace: string; packagesFile: string; count: number } {
  const workspace = getWorkspace()
  return {
    workspace,
    packagesFile: getPackagesFile(),
    count: packages.length
  }
}

export interface PublishChannelInfo {
  platform: WbPlatform
  channel: 'wechat_service_api' | 'browser_rpa'
  implemented: boolean
  configured: boolean
}

export function getPublishChannelInfo(): PublishChannelInfo[] {
  return PLATFORMS.map((platform) => ({
    platform,
    channel: platform === 'fuwuhao' ? 'wechat_service_api' : 'browser_rpa',
    implemented: true,
    configured: platform === 'fuwuhao'
      ? Boolean(getWeChatConfig())
      : rpaProfileExists(platform as 'douyin' | 'xiaohongshu' | 'shipinhao')
  }))
}

export function resetPublishStateForTests(): void {
  packages = []
  adapters.clear()
}

export { PLATFORMS as PUBLISH_PLATFORMS }
