import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type {
  DigitalHumanProviderInfo,
  DigitalHumanProviderKind,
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

const AUDIO_ONLY_EXTS = new Set(['.mp3', '.wav', '.m4a', '.flac', '.aac', '.ogg', '.opus'])

const PERSONA_STYLES: Array<{ label: string; keywords: string[]; prompt: string }> = [
  { label: '悬疑叙事', keywords: ['鬼', '怪', '灵异', '恐怖', '故事', '传说', '法师', '道教', '佛教'], prompt: 'mysterious storyteller, calm expressive face' },
  { label: '商业专业', keywords: ['产品', '商业', '创业', '增长', '销售', '职场', '管理', '效率'], prompt: 'professional business presenter, confident friendly expression' },
  { label: '科技前沿', keywords: ['AI', '科技', '互联网', '编程', '数码', '模型', '软件', '数据'], prompt: 'modern technology presenter, curious intelligent expression' },
  { label: '旅行生活', keywords: ['旅行', '城市', '美食', '生活', '户外', '风景', '探店'], prompt: 'warm lifestyle presenter, relaxed approachable expression' },
  { label: '情感陪伴', keywords: ['情感', '心理', '关系', '成长', '陪伴', '压力', '焦虑'], prompt: 'gentle emotional wellness presenter, empathetic expression' },
  { label: '知识教育', keywords: ['知识', '历史', '文化', '教育', '学习', '科普', '方法论'], prompt: 'knowledge sharing host, focused trustworthy expression' }
]

interface DigitalHumanCommandConfig {
  enabled: boolean
  name: string
  command: string
  args: string[]
  timeoutMs: number
}

interface DigitalHumanDIdConfig {
  enabled: boolean
  name: string
  apiBase: string
  authorization: string
  voiceProvider: 'microsoft'
  voiceId: string
  timeoutMs: number
  pollIntervalMs: number
}

type ReadyDigitalHumanConfig =
  | ({ provider: 'command' } & DigitalHumanCommandConfig)
  | ({ provider: 'd_id' } & DigitalHumanDIdConfig)

interface GenerationStore {
  assets: GenerationAsset[]
  runs: GenerationRun[]
}

const emptyStore: GenerationStore = { assets: [], runs: [] }

function getPersonaImageBase(): string {
  return process.env['AI_PERSONA_IMAGE_BASE'] ?? 'https://image.pollinations.ai'
}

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
  const providerRaw = typeof raw.provider === 'string' && raw.provider.trim() ? raw.provider.trim() : 'command'
  if (providerRaw !== 'command' && providerRaw !== 'd_id') {
    return invalidDigitalHuman(name, `provider 不支持：${providerRaw}`)
  }
  const provider = providerRaw as DigitalHumanProviderKind
  if (raw.enabled !== true) {
    return {
      status: 'unconfigured',
      name,
      provider,
      configFile,
      message: '配置存在但 enabled 不是 true。'
    }
  }

  if (provider === 'd_id') {
    const apiKey = process.env['D_ID_API_KEY'] || (typeof raw.apiKey === 'string' ? raw.apiKey : '')
    if (!apiKey.trim()) {
      return invalidDigitalHuman(name, '缺少 D-ID API key（可用 D_ID_API_KEY 环境变量或配置中的 apiKey，不要提交凭据）')
    }
    const voiceId = typeof raw.voiceId === 'string' ? raw.voiceId.trim() : ''
    return {
      status: 'ready',
      name,
      provider,
      configFile,
      message: voiceId
        ? `已接入 D-ID 云端数字人，语音 ${voiceId}。`
        : '已接入 D-ID 云端数字人，使用默认语音。'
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
    provider,
    configFile,
    command,
    message: '已接入外部模型命令；生成后会统一加 AI 标识。'
  }
}

function getReadyDigitalHumanConfig(): ReadyDigitalHumanConfig | null {
  const info = getDigitalHumanProviderInfo()
  if (info.status === 'unconfigured') return null
  if (info.status === 'invalid') {
    throw new Error(`外部数字人模型配置无效：${info.message ?? '未知错误'}`)
  }
  const raw = JSON.parse(fs.readFileSync(info.configFile, 'utf8')) as Record<string, unknown>
  const timeoutRaw = Number(raw.timeoutMs)
  if (info.provider === 'd_id') {
    const apiKey = process.env['D_ID_API_KEY'] || (typeof raw.apiKey === 'string' ? raw.apiKey : '')
    return {
      provider: 'd_id',
      enabled: true,
      name: info.name,
      apiBase: typeof raw.apiBase === 'string' && raw.apiBase.trim()
        ? raw.apiBase.trim().replace(/\/$/, '')
        : 'https://api.d-id.com',
      authorization: buildDIdAuthorization(apiKey),
      voiceProvider: 'microsoft',
      voiceId: typeof raw.voiceId === 'string' ? raw.voiceId.trim() : '',
      timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? Math.floor(timeoutRaw) : 900000,
      pollIntervalMs: Math.max(0, Number(raw.pollIntervalMs) || 3000)
    }
  }
  if (!info.command) {
    throw new Error('外部数字人模型配置无效：缺少 command')
  }
  return {
    provider: 'command',
    enabled: true,
    name: info.name,
    command: info.command,
    args: Array.isArray(raw.args) ? raw.args.map((item) => String(item)) : [],
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw > 0 ? Math.floor(timeoutRaw) : 0
  }
}

function buildDIdAuthorization(apiKey: string): string {
  const value = apiKey.trim()
  if (value.toLowerCase().startsWith('basic ')) return value
  if (value.includes(':')) {
    return `Basic ${Buffer.from(value).toString('base64')}`
  }
  return `Bearer ${value}`
}

async function readDIdError(response: Response): Promise<string> {
  const text = await response.text()
  try {
    const parsed = JSON.parse(text) as { kind?: unknown; description?: unknown }
    const kind = typeof parsed.kind === 'string' ? parsed.kind : ''
    const description = typeof parsed.description === 'string' ? parsed.description : ''
    if (kind || description) return `${kind} ${description}`.trim()
  } catch {
    // Keep the raw body out of normal logs if it is not structured JSON.
  }
  return text.slice(-400)
}

async function assertDIdResponse(response: Response): Promise<Record<string, unknown>> {
  if (!response.ok) {
    throw new Error(`D-ID API ${response.status}：${await readDIdError(response)}`)
  }
  return await response.json() as Record<string, unknown>
}

function dIdMimeType(filePath: string, kind: 'image' | 'audio'): string {
  const ext = path.extname(filePath).toLowerCase()
  if (kind === 'image') {
    if (ext === '.png') return 'image/png'
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg'
  }
  if (ext === '.mp4') return 'video/mp4'
  if (ext === '.mov') return 'video/quicktime'
  if (ext === '.mp3') return 'audio/mpeg'
  if (ext === '.wav') return 'audio/wav'
  if (ext === '.m4a') return 'audio/mp4'
  return kind === 'image' ? 'application/octet-stream' : 'application/octet-stream'
}

async function uploadDIdFile(
  config: DigitalHumanDIdConfig,
  kind: 'image' | 'audio',
  filePath: string
): Promise<string> {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).size === 0) {
    throw new Error(`D-ID 上传文件不存在：${filePath}`)
  }
  const endpoint = kind === 'image' ? 'images' : 'audios'
  const field = kind === 'image' ? 'image' : 'audio'
  const form = new FormData()
  const buffer = new Uint8Array(await fs.promises.readFile(filePath))
  form.append(field, new Blob([buffer], { type: dIdMimeType(filePath, kind) }), path.basename(filePath))
  const response = await fetch(`${config.apiBase}/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: config.authorization },
    body: form
  })
  const result = await assertDIdResponse(response)
  const url = typeof result['url'] === 'string' ? result['url'] : ''
  if (!url) throw new Error('D-ID 文件上传成功但响应缺少 URL')
  return url
}

async function pollDIdTalk(config: DigitalHumanDIdConfig, talkId: string): Promise<string> {
  const deadline = config.timeoutMs > 0 ? Date.now() + config.timeoutMs : Number.MAX_SAFE_INTEGER
  let lastStatus = 'unknown'
  while (Date.now() < deadline) {
    const response = await fetch(`${config.apiBase}/talks/${encodeURIComponent(talkId)}`, {
      headers: { Authorization: config.authorization }
    })
    const result = await assertDIdResponse(response)
    lastStatus = typeof result['status'] === 'string' ? result['status'] : 'unknown'
    if (lastStatus === 'done') {
      const resultUrl = typeof result['result_url'] === 'string' ? result['result_url'] : ''
      if (!resultUrl.startsWith('https://')) {
        throw new Error('D-ID 生成完成但 result_url 不是可下载的 HTTPS 地址')
      }
      return resultUrl
    }
    if (lastStatus === 'error' || lastStatus === 'rejected') {
      throw new Error(`D-ID 数字人生成失败：${lastStatus}`)
    }
    if (config.pollIntervalMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, config.pollIntervalMs))
    }
  }
  throw new Error(`D-ID 数字人生成超时，最后状态：${lastStatus}`)
}

async function downloadDIdResult(resultUrl: string, outputPath: string): Promise<void> {
  const response = await fetch(resultUrl)
  if (!response.ok) {
    throw new Error(`D-ID 结果视频下载失败：HTTP ${response.status}`)
  }
  const data = new Uint8Array(await response.arrayBuffer())
  if (data.byteLength === 0) throw new Error('D-ID 结果视频为空')
  await fs.promises.writeFile(outputPath, data)
}

async function runDIdDigitalHuman(
  input: GenerationRunInput,
  asset: GenerationAsset,
  config: DigitalHumanDIdConfig,
  rawOutputPath: string
): Promise<void> {
  const imageUrl = await uploadDIdFile(config, 'image', asset.path)
  let script: Record<string, unknown>
  if (input.audioPath) {
    assertUsableMedia(input.audioPath, '数字人音频')
    const audioUrl = await uploadDIdFile(config, 'audio', input.audioPath)
    script = { type: 'audio', audio_url: audioUrl }
  } else if (input.textPrompt && input.textPrompt.trim()) {
    script = { type: 'text', input: input.textPrompt.trim() }
    if (config.voiceId) {
      script.provider = {
        type: config.voiceProvider,
        voice_id: config.voiceId,
        language: 'zh-CN'
      }
    }
  } else {
    throw new Error('D-ID 数字人生成需要数字人音频或播报文本')
  }
  const response = await fetch(`${config.apiBase}/talks`, {
    method: 'POST',
    headers: {
      Authorization: config.authorization,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      source_url: imageUrl,
      script,
      name: input.taskName || 'LeeDesk Digital Human',
      config: { result_format: 'mp4', stitch: true }
    })
  })
  const created = await assertDIdResponse(response)
  const talkId = typeof created['id'] === 'string' ? created['id'] : ''
  if (!talkId) throw new Error('D-ID 任务创建成功但响应缺少 id')
  const resultUrl = await pollDIdTalk(config, talkId)
  await downloadDIdResult(resultUrl, rawOutputPath)
}

function selectPersonaStyle(query: string): { label: string; prompt: string } {
  const clean = query.toLowerCase()
  const style = PERSONA_STYLES.find((item) => item.keywords.some((keyword) => clean.includes(keyword.toLowerCase())))
    ?? PERSONA_STYLES[PERSONA_STYLES.length - 1]
  return { label: style.label, prompt: style.prompt }
}

async function importGeneratedDigitalHumanAsset(query: string): Promise<GenerationAsset> {
  const style = selectPersonaStyle(query)
  const theme = query.replace(/\s+/g, ' ').trim().slice(0, 240)
  const prompt = [
    'AI generated fictional person portrait',
    style.prompt,
    'front-facing head and shoulders',
    'photorealistic, natural skin texture, neutral studio lighting',
    'clean simple background, suitable as a digital human source image',
    'no real person likeness, no celebrity likeness, no logos, no text',
    theme
  ].join(', ')
  const url = `${getPersonaImageBase()}/prompt/${encodeURIComponent(prompt)}?width=768&height=768&nologo=true`
  const response = await fetch(url)
  if (!response.ok) throw new Error(`自动形象生成失败：HTTP ${response.status}`)
  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.startsWith('image/')) {
    throw new Error(`自动形象服务返回的不是图片：${contentType || 'unknown'}`)
  }
  const ext = contentType.includes('png') ? '.png' : '.jpg'
  const assetsDir = getAssetsDir()
  fs.mkdirSync(assetsDir, { recursive: true })
  const tempPath = path.join(assetsDir, `persona-${Date.now()}-${randomUUID().slice(0, 8)}${ext}`)
  const data = new Uint8Array(await response.arrayBuffer())
  if (data.byteLength < 1024) throw new Error('自动形象服务返回的图片为空')
  await fs.promises.writeFile(tempPath, data)
  try {
    return await importGenerationAsset({
      sourcePath: tempPath,
      kind: 'digital_human',
      name: `自动形象 · ${style.label} · ${new Date().toISOString().slice(0, 19)}`,
      source: url,
      license: 'AI 合成虚构人物（Pollinations）；未使用真人肖像；商用前以服务条款为准。',
      tags: ['自动形象', 'AI 合成', style.label],
      authorized: true
    })
  } finally {
    await fs.promises.rm(tempPath, { force: true })
  }
}

function resolvePersonaQuery(input: GenerationRunInput): string {
  return [input.personaQuery, input.textPrompt, input.taskName]
    .filter(Boolean)
    .join(' ')
    .trim() || input.taskName
}

function requireReadyDigitalHumanConfig(): ReadyDigitalHumanConfig {
  const info = getDigitalHumanProviderInfo()
  if (info.status !== 'ready') {
    throw new Error(`外部数字人模型配置无效：${info.message ?? '请检查 digital-human.json'}`)
  }
  const config = getReadyDigitalHumanConfig()
  if (!config) throw new Error('外部数字人模型配置无效：无法读取配置')
  return config
}
function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}

function persist(): void {
  const file = getRegistryFile()
  fs.mkdirSync(path.dirname(file), { recursive: true })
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

function prepareOutputPaths(input: GenerationRunInput, mode: GenerationMode): { outDir: string; outputPath: string; rawOutputPath: string; originalAudioPath: string } {
  const outDir = path.join(input.taskDir, 'generation')
  fs.mkdirSync(outDir, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const outputPath = path.join(outDir, `${mode}-${stamp}.mp4`)
  return {
    outDir,
    outputPath,
    rawOutputPath: path.join(outDir, `${mode}-external-${stamp}.mp4`),
    originalAudioPath: path.join(outDir, `${mode}-original-audio-${stamp}.wav`)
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

async function ensureOriginalAudio(input: GenerationRunInput, audioPath: string): Promise<GenerationRunInput> {
  if (AUDIO_ONLY_EXTS.has(path.extname(input.sourcePath).toLowerCase())) {
    return { ...input, audioPath: input.sourcePath }
  }
  await runFfmpeg([
    '-y', '-i', input.sourcePath, '-vn', '-ac', '1', '-ar', '48000',
    '-c:a', 'pcm_s16le', audioPath
  ])
  if (!fs.existsSync(audioPath) || fs.statSync(audioPath).size === 0) {
    throw new Error(`无法从切片提取原音频：${input.sourcePath}`)
  }
  return { ...input, audioPath }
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
  const paths = prepareOutputPaths(input, input.mode)
  const outputPath = paths.outputPath
  const runId = randomUUID()
  const startedAt = new Date().toISOString()
  let asset: GenerationAsset | null = null
  try {
    if (input.autoPersona) {
      if (input.mode !== 'digital_human') throw new Error('自动形象仅支持数字人播报模式')
      requireReadyDigitalHumanConfig()
      asset = await importGeneratedDigitalHumanAsset(resolvePersonaQuery(input))
    } else {
      if (input.assetIds.length !== 1) {
        throw new Error(`${input.mode} 模式需要选择一个素材`)
      }
      asset = assetById(input.assetIds[0], input.mode)
    }

    let externalConfig: ReadyDigitalHumanConfig | null = null
    let externalInput = input
    if (input.mode === 'digital_human') {
      externalConfig = getReadyDigitalHumanConfig()
      if (externalConfig) {
        externalInput = await ensureOriginalAudio(input, paths.originalAudioPath)
      }
    }

    if (externalConfig) {
      if (externalConfig.provider === 'd_id') {
        await runDIdDigitalHuman(externalInput, asset, externalConfig, paths.rawOutputPath)
      } else {
        const providerArgs = fillDigitalHumanArgs(externalInput, asset, externalConfig, paths.rawOutputPath)
        await runCommand(externalConfig.command, providerArgs, externalConfig.timeoutMs)
      }
      if (!fs.existsSync(paths.rawOutputPath) || fs.statSync(paths.rawOutputPath).size === 0) {
        throw new Error(`外部数字人模型没有生成视频：${paths.rawOutputPath}`)
      }
      await runFfmpeg(buildExternalPostprocessArgs(paths.rawOutputPath, outputPath))
      fs.rmSync(paths.rawOutputPath, { force: true })
    } else if (asset) {
      await runFfmpeg(buildFfmpegArgs(input, asset, outputPath))
    } else {
      throw new Error('生成素材不存在')
    }

    const run: GenerationRun = {
      id: runId,
      taskId: input.taskId,
      taskName: input.taskName,
      mode: input.mode,
      outputPath,
      sourcePath: input.sourcePath,
      assetIds: asset ? [asset.id] : [],
      status: 'succeeded',
      message: externalConfig
        ? `已使用 ${externalConfig.name} 生成；原音频口型；来源：${asset.originalSource}；授权：${asset.license}`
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
      assetIds: asset ? [asset.id] : input.assetIds,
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
