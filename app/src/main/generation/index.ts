import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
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
    runs: current.runs.length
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

function buildFfmpegArgs(input: GenerationRunInput, asset: GenerationAsset): string[] {
  const outDir = path.join(input.taskDir, 'generation')
  fs.mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outputPath = path.join(outDir, `${input.mode}-${stamp}.mp4`)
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

function runFfmpeg(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const ffmpeg = process.env['FFMPEG_BIN'] ?? 'ffmpeg'
    const child = spawn(ffmpeg, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    child.stdout.on('data', (data: Buffer) => { stdout += data.toString() })
    child.stderr.on('data', (data: Buffer) => { stderr += data.toString() })
    child.on('error', (error) => reject(error))
    child.on('close', (code) => {
      if (code === 0) {
        resolve()
        return
      }
      const reason = stderr.trim() || stdout.trim() || `ffmpeg 退出码 ${code ?? 'unknown'}`
      reject(new Error(reason.slice(-1200)))
    })
  })
}

export async function createGenerationRun(input: GenerationRunInput): Promise<GenerationRun> {
  assertUsableMedia(input.sourcePath, '合成源')
  const requiredKind = input.mode
  if (input.assetIds.length !== 1) {
    throw new Error(`${input.mode} 模式需要选择一个素材`)
  }
  const asset = assetById(input.assetIds[0], requiredKind)

  const args = buildFfmpegArgs(input, asset)
  const outputPath = args[args.length - 1]
  const runId = randomUUID()
  const startedAt = new Date().toISOString()
  try {
    await runFfmpeg(args)
    const run: GenerationRun = {
      id: runId,
      taskId: input.taskId,
      taskName: input.taskName,
      mode: input.mode,
      outputPath,
      sourcePath: input.sourcePath,
      assetIds: [asset.id],
      status: 'succeeded',
      message: `已生成，来源：${asset.originalSource}；授权：${asset.license}`,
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
