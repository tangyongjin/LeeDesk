import { app, clipboard } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {
  AssetKind,
  ContentKind,
  ContentOutput,
  CreateIdeaInput,
  CreateTopicInput,
  Inspiration,
  LinkMetadata,
  LinkMetadataStatus,
  Topic,
  TopicAsset,
  TopicDetail,
  UpdateAssetInput,
  UpdateContentInput,
  UpdateIdeaInput,
  UpdateTopicInput
} from '../../shared/types'

interface StoreState {
  topics: Topic[]
  assets: TopicAsset[]
  ideas: Inspiration[]
  outputs: ContentOutput[]
}

const extensionKinds: Record<string, AssetKind> = {
  '.jpg': 'image',
  '.jpeg': 'image',
  '.png': 'image',
  '.webp': 'image',
  '.gif': 'image',
  '.heic': 'image',
  '.mp4': 'video',
  '.mov': 'video',
  '.m4v': 'video',
  '.avi': 'video',
  '.mkv': 'video',
  '.mp3': 'audio',
  '.wav': 'audio',
  '.m4a': 'audio',
  '.aac': 'audio',
  '.flac': 'audio',
  '.pdf': 'document',
  '.doc': 'document',
  '.docx': 'document',
  '.md': 'document',
  '.txt': 'document',
  '.rtf': 'document'
}

function getStorePath(): string {
  const dataDir = app.isPackaged
    ? app.getPath('userData')
    : path.resolve(app.getAppPath(), '..', 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  return path.join(dataDir, 'leedesk.json')
}

function emptyState(): StoreState {
  return {
    topics: [],
    assets: [],
    ideas: [],
    outputs: []
  }
}

function archiveCorruptState(filePath: string, error: unknown): void {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupPath = `${filePath}.corrupt-${stamp}-${crypto.randomUUID().slice(0, 8)}`
  try {
    fs.renameSync(filePath, backupPath)
    console.error(`数据文件损坏，已备份到 ${backupPath}`, error)
  } catch (backupError) {
    console.error(`数据文件损坏，且备份失败：${filePath}`, error, backupError)
  }
}

function readState(filePath: string): StoreState {
  if (!fs.existsSync(filePath)) return emptyState()

  let parsed: Partial<StoreState>
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    parsed = JSON.parse(raw) as Partial<StoreState>
  } catch (error) {
    archiveCorruptState(filePath, error)
    return emptyState()
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    archiveCorruptState(filePath, new Error('数据文件根节点必须是 JSON 对象'))
    return emptyState()
  }

  return {
    topics: Array.isArray(parsed.topics) ? parsed.topics : [],
    assets: (Array.isArray(parsed.assets) ? parsed.assets : []).map((asset) => ({
      ...asset,
      tags: normalizeTags(asset.tags)
    })),
    ideas: Array.isArray(parsed.ideas) ? parsed.ideas : [],
    outputs: (Array.isArray(parsed.outputs) ? parsed.outputs : []).map((output) => ({
      ...output,
      assetIds: output.assetIds ?? []
    }))
  }
}

function getAssetKind(filePath: string): AssetKind {
  return extensionKinds[path.extname(filePath).toLowerCase()] ?? 'other'
}

function normalizeTags(tags?: string[]): string[] {
  const normalized = new Set<string>()
  for (const rawTag of tags ?? []) {
    const tag = rawTag.trim().slice(0, 24)
    if (!tag) continue
    normalized.add(tag)
    if (normalized.size >= 12) break
  }
  return [...normalized]
}

const storePath = getStorePath()
let state = readState(storePath)

function save(): void {
  const tempPath = `${storePath}.tmp-${process.pid}-${crypto.randomUUID().slice(0, 8)}`
  const file = fs.openSync(tempPath, 'w')

  try {
    fs.writeFileSync(file, JSON.stringify(state, null, 2), 'utf8')
    fs.fsyncSync(file)
    fs.closeSync(file)
    fs.renameSync(tempPath, storePath)
  } catch (error) {
    try {
      fs.closeSync(file)
    } catch {
      // 文件可能已经关闭，无需再次处理。
    }
    try {
      fs.unlinkSync(tempPath)
    } catch {
      // 临时文件可能尚未创建成功，无需再次处理。
    }
    throw error
  }
}

function getTopic(topicId: string): Topic {
  const topic = state.topics.find((item) => item.id === topicId)
  if (!topic) throw new Error(`选题不存在：${topicId}`)
  return topic
}

function getAsset(assetId: string): TopicAsset {
  const asset = state.assets.find((item) => item.id === assetId)
  if (!asset) throw new Error(`素材不存在：${assetId}`)
  return asset
}

function getIdea(ideaId: string): Inspiration {
  const idea = state.ideas.find((item) => item.id === ideaId)
  if (!idea) throw new Error(`灵感不存在：${ideaId}`)
  return idea
}

function getOutput(outputId: string): ContentOutput {
  const output = state.outputs.find((item) => item.id === outputId)
  if (!output) throw new Error(`内容产出不存在：${outputId}`)
  return output
}

function collectFiles(inputPath: string): string[] {
  const stat = fs.statSync(inputPath)
  if (stat.isFile()) return [inputPath]

  const files: string[] = []
  const entries = fs.readdirSync(inputPath, { withFileTypes: true })
  for (const entry of entries) {
    const childPath = path.join(inputPath, entry.name)
    if (entry.name === '.DS_Store') continue
    if (entry.isDirectory()) {
      files.push(...collectFiles(childPath))
    } else if (entry.isFile()) {
      files.push(childPath)
    }
  }
  return files
}

export function listTopics(): Topic[] {
  return [...state.topics].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function listIdeas(): Inspiration[] {
  return [...state.ideas].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function getTopicDetail(topicId: string): TopicDetail {
  getTopic(topicId)
  return {
    topic: getTopic(topicId),
    assets: state.assets
      .filter((asset) => asset.topicId === topicId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    outputs: state.outputs
      .filter((output) => output.topicId === topicId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    ideas: state.ideas
      .filter((idea) => idea.topicIds.includes(topicId))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }
}

export function createTopic(input: CreateTopicInput): Topic {
  const title = input.title.trim()
  if (!title) throw new Error('选题标题不能为空')

  const now = new Date().toISOString()
  const topic: Topic = {
    id: crypto.randomUUID(),
    title,
    note: input.note?.trim() ?? '',
    status: 'idea',
    createdAt: now,
    updatedAt: now
  }
  state.topics.push(topic)
  save()
  return topic
}

export function updateTopic(topicId: string, input: UpdateTopicInput): Topic {
  const topic = getTopic(topicId)
  if (input.title !== undefined) topic.title = input.title.trim()
  if (input.note !== undefined) topic.note = input.note
  if (input.status !== undefined) topic.status = input.status
  topic.updatedAt = new Date().toISOString()
  save()
  return topic
}

export function deleteTopic(topicId: string): void {
  getTopic(topicId)
  state.topics = state.topics.filter((topic) => topic.id !== topicId)
  state.assets = state.assets.filter((asset) => asset.topicId !== topicId)
  state.outputs = state.outputs.filter((output) => output.topicId !== topicId)

  for (const idea of state.ideas) {
    idea.topicIds = idea.topicIds.filter((id) => id !== topicId)
  }
  save()
}

export function importPaths(topicId: string, paths: string[]): TopicAsset[] {
  getTopic(topicId)

  const imported: TopicAsset[] = []
  for (const inputPath of paths) {
    for (const filePath of collectFiles(inputPath)) {
      const stat = fs.statSync(filePath)
      const now = new Date().toISOString()
      const asset: TopicAsset = {
        id: crypto.randomUUID(),
        topicId,
        name: path.basename(filePath),
        path: path.resolve(filePath),
        kind: getAssetKind(filePath),
        size: stat.size,
        note: '',
        tags: [],
        createdAt: now,
        updatedAt: now
      }
      state.assets.push(asset)
      imported.push(asset)
    }
  }

  const topic = getTopic(topicId)
  topic.updatedAt = new Date().toISOString()
  save()
  return imported
}

export function importClipboardImage(topicId: string): TopicAsset {
  getTopic(topicId)

  const image = clipboard.readImage()
  if (image.isEmpty()) throw new Error('剪贴板中没有可导入的图片')

  const dataDir = app.isPackaged
    ? app.getPath('userData')
    : path.resolve(app.getAppPath(), '..', 'data')
  const screenshotDir = path.join(dataDir, 'screenshots', topicId)
  fs.mkdirSync(screenshotDir, { recursive: true })

  const now = new Date()
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\..+$/, '')
  const fileName = `screenshot-${stamp}-${crypto.randomUUID().slice(0, 8)}.png`
  const filePath = path.join(screenshotDir, fileName)
  fs.writeFileSync(filePath, image.toPNG())

  const imported = importPaths(topicId, [filePath])
  const asset = imported[0]
  if (!asset) throw new Error('截图保存成功，但素材记录创建失败')
  return asset
}

function decodeHtml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .trim()
}

function getMetaContent(html: string, key: string): string {
  const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const tagPattern = new RegExp(
    `<meta[^>]+(?:property|name)\\s*=\\s*["']${escapedKey}["'][^>]*>`,
    'i'
  )
  const tag = html.match(tagPattern)?.[0] ?? ''
  const content = tag.match(/content\s*=\s*["']([^"']+)["']/i)?.[1] ?? ''
  return decodeHtml(content)
}

export async function fetchLinkMetadata(inputUrl: string): Promise<LinkMetadata> {
  const raw = inputUrl.trim()
  if (!raw) throw new Error('链接不能为空')

  let url: URL
  try {
    url = new URL(raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw}`)
  } catch {
    throw new Error('链接格式不正确')
  }

  let html = ''
  let fetched = false
  try {
    const response = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: {
        'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 LeeDesk/0.1',
        accept: 'text/html,application/xhtml+xml'
      }
    })

    const contentType = response.headers.get('content-type') ?? ''
    if (response.ok && contentType.includes('text/html')) {
      html = await response.text()
      fetched = true
    }
  } catch {
    // 网站可能反爬、超时或需要 JS 渲染，此时仍保存链接本身。
  }

  const title = decodeHtml(html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '')
    || getMetaContent(html, 'og:title')
    || url.hostname

  const summary = getMetaContent(html, 'og:description')
    || getMetaContent(html, 'description')
    || decodeHtml(
      html
        .replace(/<script[\s\S]*?<\/script>/gi, ' ')
        .replace(/<style[\s\S]*?<\/style>/gi, ' ')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .slice(0, 320)
    )

  return {
    url: url.toString(),
    title: title.slice(0, 180),
    summary: summary.slice(0, 480),
    metadataStatus: fetched && summary.trim() !== '' ? 'fetched' : 'incomplete'
  }
}

export async function addLink(topicId: string, inputUrl: string): Promise<TopicAsset> {
  getTopic(topicId)
  const metadata = await fetchLinkMetadata(inputUrl)
  const now = new Date().toISOString()
  const asset: TopicAsset = {
    id: crypto.randomUUID(),
    topicId,
    name: metadata.title,
    path: '',
    kind: 'link',
    size: 0,
    note: '',
    url: metadata.url,
    summary: metadata.summary,
    metadataStatus: metadata.metadataStatus,
    tags: [],
    createdAt: now,
    updatedAt: now
  }

  state.assets.push(asset)
  const topic = getTopic(topicId)
  topic.updatedAt = new Date().toISOString()
  save()
  return asset
}

export function updateAsset(assetId: string, input: UpdateAssetInput): TopicAsset {
  const asset = getAsset(assetId)

  if (input.title !== undefined) {
    if (asset.kind !== 'link') throw new Error('只有链接素材可以编辑标题')
    const title = input.title.trim()
    if (!title) throw new Error('链接标题不能为空')
    asset.name = title
  }

  if (input.summary !== undefined) {
    if (asset.kind !== 'link') throw new Error('只有链接素材可以编辑简介')
    asset.summary = input.summary.trim()
  }

  if (input.metadataStatus !== undefined) {
    if (asset.kind !== 'link') throw new Error('只有链接素材有抓取状态')
    asset.metadataStatus = input.metadataStatus
  }

  if (input.tags !== undefined) asset.tags = normalizeTags(input.tags)

  if (asset.kind === 'link' && (input.title !== undefined || input.summary !== undefined)) {
    asset.metadataStatus = 'manual'
  }

  if (input.note !== undefined) asset.note = input.note
  asset.updatedAt = new Date().toISOString()
  save()
  return asset
}

export function getMissingAssetIds(topicId: string): string[] {
  getTopic(topicId)
  return state.assets
    .filter((asset) => (
      asset.topicId === topicId &&
      asset.kind !== 'link' &&
      asset.path.trim() !== '' &&
      !fs.existsSync(asset.path)
    ))
    .map((asset) => asset.id)
}

export function repairAsset(assetId: string, inputPath: string): TopicAsset {
  const asset = getAsset(assetId)
  if (asset.kind === 'link') throw new Error('链接素材没有本地文件，不需要修复')

  const filePath = path.resolve(inputPath)
  if (!fs.existsSync(filePath)) throw new Error(`替换文件不存在：${filePath}`)

  const stat = fs.statSync(filePath)
  if (!stat.isFile()) throw new Error('修复路径必须是本地文件')

  asset.path = filePath
  asset.name = path.basename(filePath)
  asset.size = stat.size
  asset.kind = getAssetKind(filePath)
  asset.updatedAt = new Date().toISOString()
  save()
  return asset
}

export function deleteAsset(assetId: string): void {
  getAsset(assetId)
  state.assets = state.assets.filter((asset) => asset.id !== assetId)
  const now = new Date().toISOString()
  state.outputs = state.outputs.map((output) => (
    output.assetIds.includes(assetId)
      ? { ...output, assetIds: output.assetIds.filter((id) => id !== assetId), updatedAt: now }
      : output
  ))
  save()
}

export function createIdea(input: CreateIdeaInput): Inspiration {
  const text = input.text.trim()
  if (!text) throw new Error('灵感内容不能为空')

  const now = new Date().toISOString()
  const idea: Inspiration = {
    id: crypto.randomUUID(),
    text,
    topicIds: [],
    createdAt: now,
    updatedAt: now
  }
  state.ideas.push(idea)
  save()
  return idea
}

export function updateIdea(ideaId: string, input: UpdateIdeaInput): Inspiration {
  const idea = getIdea(ideaId)
  if (input.text !== undefined) {
    const text = input.text.trim()
    if (!text) throw new Error('灵感内容不能为空')
    idea.text = text
  }
  idea.updatedAt = new Date().toISOString()
  save()
  return idea
}

export function deleteIdea(ideaId: string): void {
  getIdea(ideaId)
  state.ideas = state.ideas.filter((idea) => idea.id !== ideaId)
  save()
}

export function linkIdeaToTopic(ideaId: string, topicId: string): Inspiration {
  const idea = getIdea(ideaId)
  getTopic(topicId)
  if (!idea.topicIds.includes(topicId)) idea.topicIds.push(topicId)
  idea.updatedAt = new Date().toISOString()
  save()
  return idea
}

export function unlinkIdeaFromTopic(ideaId: string, topicId: string): Inspiration {
  const idea = getIdea(ideaId)
  idea.topicIds = idea.topicIds.filter((id) => id !== topicId)
  idea.updatedAt = new Date().toISOString()
  save()
  return idea
}

export function createContentOutput(topicId: string, kind: ContentKind): ContentOutput {
  getTopic(topicId)
  const now = new Date().toISOString()
  const output: ContentOutput = {
    id: crypto.randomUUID(),
    topicId,
    kind,
    title: kind === 'short_video' ? '新短视频' : '新播客',
    script: '',
    storyboard: '',
    coverNote: '',
    outline: '',
    talkingPoints: '',
    showNotes: '',
    assetIds: [],
    createdAt: now,
    updatedAt: now
  }
  state.outputs.push(output)
  const topic = getTopic(topicId)
  topic.updatedAt = new Date().toISOString()
  save()
  return output
}

export function updateContentOutput(outputId: string, input: UpdateContentInput): ContentOutput {
  const output = getOutput(outputId)
  if (input.title !== undefined) output.title = input.title.trim() || output.title
  if (input.script !== undefined) output.script = input.script
  if (input.storyboard !== undefined) output.storyboard = input.storyboard
  if (input.coverNote !== undefined) output.coverNote = input.coverNote
  if (input.outline !== undefined) output.outline = input.outline
  if (input.talkingPoints !== undefined) output.talkingPoints = input.talkingPoints
  if (input.showNotes !== undefined) output.showNotes = input.showNotes
  output.updatedAt = new Date().toISOString()
  save()
  return output
}

export function deleteContentOutput(outputId: string): void {
  getOutput(outputId)
  state.outputs = state.outputs.filter((output) => output.id !== outputId)
  save()
}

export function linkOutputAsset(outputId: string, assetId: string): ContentOutput {
  const output = getOutput(outputId)
  const asset = getAsset(assetId)
  if (asset.topicId !== output.topicId) throw new Error('只能关联同一选题下的素材')
  if (!output.assetIds.includes(assetId)) output.assetIds.push(assetId)
  output.updatedAt = new Date().toISOString()
  save()
  return output
}

export function unlinkOutputAsset(outputId: string, assetId: string): ContentOutput {
  const output = getOutput(outputId)
  output.assetIds = output.assetIds.filter((id) => id !== assetId)
  output.updatedAt = new Date().toISOString()
  save()
  return output
}
