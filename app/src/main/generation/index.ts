import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  DigitalHumanProviderInfo,
  GenerationAsset,
  GenerationAssetKind,
  GenerationMode,
  GenerationRun,
  GenerationRunInput,
  GenerationWorkspaceInfo
} from '../../shared/types'

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp'])
const MEDIA_EXTS = new Set([
  '.png', '.jpg', '.jpeg', '.webp', '.mp4', '.mov', '.mkv', '.webm',
  '.m4v', '.avi', '.mp3', '.wav', '.m4a', '.flac', '.aac', '.ogg', '.opus'
])

interface DigitalHumanCommandConfig {
  enabled: boolean
  name: string
  command: string
  args: string[]
  timeoutMs: number
}

interface GenerationStore {
  assets: GenerationAsset[]
  runs: GenerationRun[]
}

const emptyStore: GenerationStore = { assets: [], runs: [] }

let store: GenerationStore | null = null

function getWorkspace(): string {
  return process.env['WB_ROOT']
    ?? process.env['LEEDesk_WORKSPACE']
    ?? path.join(process.cwd(), 'workbench')
}

function getRegistryFile(): string {
  return path.join(getWorkspace(), 'generation', 'registry.json')
}

function getAssetsDir(): string {
  return path.join(getWorkspace(), 'generation', 'assets')
}

function getDigitalHumanConfigFile(): string {
  return path.join(getWorkspace(), 'config', 'digital-human.json')
}

function invalidDigitalHuman(name: string, message: string): DigitalHumanProviderInfo {
  return {
    status: 'invalid',
    name: name || '外部数字人模型',
    configFile: getDigitalHumanConfigFile(),
    message
  }
}

function getDigitalHumanProviderInfo(): DigitalHumanProviderInfo {
  const configFile = getDigitalHumanConfigFile()
  if (!fs.existsSync(configFile)) {
    return {
      status: 'unconfigured',
      name: '未接入外部模型',
      configFile,
      message: '外部模型未配置时使用本地静态形象兜底。'
    }
  }

  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(fs.readFileSync(configFile, 'utf8')) as Record<string, unknown>
  } catch (error) {
    return invalidDigitalHuman('外部数字人模型', `配置不是有效 JSON：${error instanceof Error ? error.message : String(error)}`)
  }

  const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : '外部数字人模型'
  if (raw.enabled !== true) {
    return {
      status: 'unconfigured',
      name,
      configFile,
      message: '配置存在但 enabled 不是 true。'
    }
  }

  const command = typeof raw.command === 'string' ? raw.command.trim() : ''
  const args = Array.isArray(raw.args) ? raw.args.map((item) => String(item)) : []
  const timeoutRaw = Number(raw.timeoutMs)
  const timeoutMs = Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? Math.floor(timeoutRaw) : 0
  if (!command) return invalidDigitalHuman(name, '缺少 command')
  if (args.length === 0) return invalidDigitalHuman(name, '缺少 args')
  for (const placeholder of ['{assetPath}', '{rawOutputPath}']) {
    if (!args.some((arg) => arg.includes(placeholder))) {
      return invalidDigitalHuman(name, `args 缺少 ${placeholder} 占位符`)
    }
  }
  if ((command.includes('/') || command.includes('\\')) && !fs.existsSync(command)) {
    return invalidDigitalHuman(name, `命令文件不存在：${command}`)
  }

  return {
    status: 'ready',
    name,
    configFile,
    command,
    message: '已接入外部模型命令；生成后会统一加 AI 标识。'
  }
}

function getReadyDigitalHumanConfig(): DigitalHumanCommandConfig | null {
  const info = getDigitalHumanProviderInfo()
  if (info.status === 'unconfigured') return null
  if (info.status === 'invalid' || !info.command) {
    throw new Error(`外部数字人模型配置无效：${info.message ?? '未知错误'}`)
  }
  const raw = JSON.parse(fs.readFileSync(info.configFile, 'utf8')) as Record<string, unknown>
  const timeoutRaw = Number(raw.timeoutMs)
  return {
    enabled: true,
    name: info.name,
    command: info.command,
    args: Array.isArray(raw.args) ? raw.args.map((item) => String(item)) : [],
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? Math.floor(timeoutRaw) : 0
  }
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function persist(): void {
  fs.mkdirSync(getWorkspace(), { recursive: true })
  const file = getRegistryFile()
  const temp = `${file}.tmp-${process.pid}-${Date.now()}`
  fs.writeFileSync(temp, JSON.stringify(store ?? emptyStore, null, 2))
  fs.renameSync(temp, file)
}

function load(): GenerationStore {
  if (store) return store
  try {
    const raw = JSON.parse(fs.readFileSync(getRegistryFile(), 'utf-8')) as Partial<GenerationStore>
    store = {
      assets: Array.isArray(raw.assets) ? raw.assets : [],
      runs: Array.isArray(raw.runs) ? raw.runs : []
    }
  } catch {
    store = { assets: [], runs: [] }
  }
  return store
}

function normalizeTags(tags: string[]): string[] {
  return [...new Set(tags.map((tag) => tag.trim()).filter(Boolean))]
}

function assertUsableMedia(filePath: string, label: string): void {
  if (!filePath) throw new Error(`${label}文件路径为空`)
  if (!fs.existsSync(filePath)) throw new Error(`${label}文件不存在：${filePath}`)
  if (!MEDIA_EXTS.has(path.extname(filePath).toLowerCase())) {
    throw new Error(`${label}文件格式不支持：${filePath}`)
  }
}

function assetById(id: string, kind: GenerationAssetKind): GenerationAsset {
  const current = load()
  const asset = current.assets.find((item) => item.id === id)
  if (!asset) throw new Error(`生成素材不存在：${id}`)
  if (asset.kind !== kind) throw new Error(`生成素材类型不正确：${id}`)
  assertUsableMedia(asset.path, '生成素材')
  if (!asset.license.trim()) throw new Error(`生成素材缺少授权说明：${asset.name}`)
  return asset
}

export function listGenerationAssets(): GenerationAsset[] {
  return clone(load().assets).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function listGenerationRuns(): GenerationRun[] {
  return clone(load().runs).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}

export function getGenerationWorkspaceInfo(): GenerationWorkspaceInfo {
  const current = load()
  return {
    workspace: getWorkspace(),
    registryFile: getRegistryFile(),
    assetsDir: getAssetsDir(),
    assets: current.assets.length,
    runs: current.runs.length,
    digitalHuman: getDigitalHumanProviderInfo()
  }
}

export async function importGenerationAsset(input: {
  sourcePath: string
  kind: GenerationAssetKind
  name?: string
  source: string
  license: string
  tags?: string[]
  authorized?: boolean
}): Promise<GenerationAsset> {
  assertUsableMedia(input.sourcePath, '素材')

  const name = input.name?.trim() || path.basename(input.sourcePath, path.extname(input.sourcePath))
  const source = input.source.trim()
  const license = input.license.trim()
  if (!name) throw new Error('素材名称不能为空')
  if (!source) throw new Error('素材来源不能为空')
  if (license.length < 2) throw new Error('请填写可追溯的授权 / 许可说明')
  if (input.kind === 'presenter' && input.authorized !== true) {
    throw new Error('真人出镜素材必须确认已取得肖像授权')
  }

  const current = load()
  const id = randomUUID()
  const ext = path.extname(input.sourcePath).toLowerCase()
  fs.mkdirSync(getAssetsDir(), { recursive: true })
  const dest = path.join(getAssetsDir(), `${id}${ext}`)
  fs.copyFileSync(input.sourcePath, dest)

  const asset: GenerationAsset = {
    id,
    kind: input.kind,
    name,
    path: dest,
    originalSource: source,
    license,
    tags: normalizeTags(input.tags ?? []),
    authorized: input.authorized === true,
    createdAt: new Date().toISOString()
  }
  current.assets.unshift(asset)
  persist()
  return clone(asset)
}

export function deleteGenerationAsset(assetId: string): void {
  const current = load()
  const index = current.assets.findIndex((item) => item.id === assetId)
  if (index < 0) throw new Error(`生成素材不存在：${assetId}`)
  const [asset] = current.assets.splice(index, 1)
  persist()
  if (asset.path.startsWith(getAssetsDir() + path.sep) && fs.existsSync(asset.path)) {
    fs.rmSync(asset.path)
  }
}

export function matchBrollAssets(query: string, limit = 8): GenerationAsset[] {
  const cleanQuery = query.toLowerCase()
  const words = cleanQuery.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length > 1)
  return listGenerationAssets()
    .filter((asset) => asset.kind === 'broll')
    .map((asset) => {
      const haystack = [asset.name, ...asset.tags, asset.originalSource].join(' ').toLowerCase()
      const wordScore = words.reduce((sum, word) => sum + (haystack.includes(word) ? 1 : 0), 0)
      const tagScore = asset.tags.reduce((sum, tag) => sum + (cleanQuery.includes(tag.toLowerCase()) ? 2 : 0), 0)
      return { asset, score: wordScore + tagScore }
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || b.asset.createdAt.localeCompare(a.asset.createdAt))
    .slice(0, limit)
    .map((item) => item.asset)
}

function drawAiLabel(): string {
  return "drawtext=text='AI 生成':fontsize=64:fontcolor=white:box=1:boxcolor=black@0.6:boxborderw=28:x=(w-text_w)/2:y=72"
}

function pushImageInput(args: string[], filePath: string): void {
  if (IMAGE_EXTS.has(path.extname(filePath).toLowerCase())) args.push('-loop', '1')
  args.push('-i', filePath)
}

function buildFfmpegArgs(input: GenerationRunInput, asset: GenerationAsset, outputPath: string): string[] {
  const args = ['-y']

  if (input.mode === 'digital_human') {
    args.push('-loop', '1', '-i', asset.path, '-i', input.sourcePath)
    args.push('-filter_complex', `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,${drawAiLabel()}[v]`)
    args.push('-map', '[v]', '-map', '1:a?', '-shortest')
  } else {
    args.push('-i', input.sourcePath)
    pushImageInput(args, asset.path)
    const overlayLabel = input.mode === 'broll' ? 'broll' : 'presenter'
    const position = input.mode === 'broll' ? '36:36' : '36:H-h-36'
    args.push('-filter_complex', [
      '[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920[base]',
      `[1:v]scale=540:960:force_original_aspect_ratio=increase,crop=540:960[${overlayLabel}]`,
      `[base][${overlayLabel}]overlay=${position}:shortest=1,${drawAiLabel()}[v]`
    ].join(';'))
    args.push('-map', '[v]', '-map', '0:a?', '-shortest')
  }

  args.push('-c:v', 'libx264', '-c:a', 'aac', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', outputPath)
  return args
}

function runCommand(command: string, args: string[], timeoutMs = 0): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    const timer = timeoutMs > 0
      ? setTimeout(() => child.kill('SIGTERM'), timeoutMs)
      : null
    child.stdout?.on('data', (data: Buffer) => { stdout += data.toString() })
    child.stderr?.on('data', (data: Buffer) => { stderr += data.toString() })
    child.on('error', (error) => {
      if (timer) clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code, signal) => {
      if (timer) clearTimeout(timer)
      if (code === 0) {
        resolve()
        return
      }
      const reason = signal
        ? `外部模型被终止：${signal}`
        : stderr.trim() || stdout.trim() || `外部模型退出码 ${code ?? 'unknown'}`
      reject(new Error(reason.slice(-1200)))
    })
  })
}

function runFfmpeg(args: string[]): Promise<void> {
  return runCommand(process.env['FFMPEG_BIN'] ?? 'ffmpeg', args)
}

function prepareOutputPaths(input: GenerationRunInput, mode: GenerationMode): { outDir: string; outputPath: string; rawOutputPath: string } {
  const outDir = path.join(input.taskDir, 'generation')
  fs.mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outputPath = path.join(outDir, `${mode}-${stamp}.mp4`)
  return {
    outDir,
    outputPath,
    rawOutputPath: path.join(outDir, `${mode}-external-${stamp}.mp4`)
  }
}

function fillDigitalHumanArgs(input: GenerationRunInput, asset: GenerationAsset, config: DigitalHumanCommandConfig, rawOutputPath: string): string[] {
  return config.args.map((arg) => arg
    .replaceAll('{assetPath}', asset.path)
    .replaceAll('{sourcePath}', input.sourcePath)
    .replaceAll('{audioPath}', input.audioPath ?? input.sourcePath)
    .replaceAll('{rawOutputPath}', rawOutputPath)
    .replaceAll('{prompt}', input.textPrompt ?? ''))
}

function buildExternalPostprocessArgs(rawOutputPath: string, outputPath: string): string[] {
  return [
    '-y',
    '-i', rawOutputPath,
    '-filter_complex', `[0:v]scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,${drawAiLabel()}[v]`,
    '-map', '[v]', '-map', '0:a?',
    '-c:v', 'libx264', '-c:a', 'aac', '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
    outputPath
  ]
}

export async function createGenerationRun(input: GenerationRunInput): Promise<GenerationRun> {
  assertUsableMedia(input.sourcePath, '合成源')
  const requiredKind = input.mode
  if (input.assetIds.length !== 1) {
    throw new Error(`${input.mode} 模式需要选择一个素材`)
  }
  const asset = assetById(input.assetIds[0], requiredKind)

  const paths = prepareOutputPaths(input, input.mode)
  const outputPath = paths.outputPath
  let externalConfig: DigitalHumanCommandConfig | null = null
  const runId = randomUUID()
  const startedAt = new Date().toISOString()
  try {
    externalConfig = input.mode === 'digital_human'
      ? getReadyDigitalHumanConfig()
      : null
    if (externalConfig) {
      const providerArgs = fillDigitalHumanArgs(input, asset, externalConfig, paths.rawOutputPath)
      await runCommand(externalConfig.command, providerArgs, externalConfig.timeoutMs)
      if (!fs.existsSync(paths.rawOutputPath) || fs.statSync(paths.rawOutputPath).size === 0) {
        throw new Error(`外部数字人模型没有生成视频：${paths.rawOutputPath}`)
      }
      await runFfmpeg(buildExternalPostprocessArgs(paths.rawOutputPath, outputPath))
      fs.rmSync(paths.rawOutputPath, { force: true })
    } else {
      await runFfmpeg(buildFfmpegArgs(input, asset, outputPath))
    }
    const run: GenerationRun = {
      id: runId,
      taskId: input.taskId,
      taskName: input.taskName,
      mode: input.mode,
      outputPath,
      sourcePath: input.sourcePath,
      assetIds: [asset.id],
      status: 'succeeded',
      message: externalConfig
        ? `已使用 ${externalConfig.name} 生成；来源：${asset.originalSource}；授权：${asset.license}`
        : `已生成，来源：${asset.originalSource}；授权：${asset.license}`,
      createdAt: startedAt
    }
    load().runs.unshift(run)
    persist()
    return clone(run)
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    const run: GenerationRun = {
      id: runId,
      taskId: input.taskId,
      taskName: input.taskName,
      mode: input.mode,
      outputPath,
      sourcePath: input.sourcePath,
      assetIds: [asset.id],
      status: 'failed',
      message,
      createdAt: startedAt
    }
    load().runs.unshift(run)
    persist()
    if (fs.existsSync(outputPath) && fs.statSync(outputPath).size === 0) fs.rmSync(outputPath)
    throw error
  }
}

export function resetGenerationStoreForTests(): void {
  store = null
}
