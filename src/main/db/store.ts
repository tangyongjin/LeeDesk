import { app } from 'electron'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import type {
  AssetKind,
  CreateTopicInput,
  Topic,
  TopicAsset,
  TopicDetail,
  TopicStatus,
  UpdateAssetInput,
  UpdateTopicInput
} from '../../shared/types'

interface StoreState {
  topics: Topic[]
  assets: TopicAsset[]
}

const defaultState: StoreState = {
  topics: [],
  assets: []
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
    : path.join(process.cwd(), 'data')
  fs.mkdirSync(dataDir, { recursive: true })
  return path.join(dataDir, 'leedesk.json')
}

function readState(filePath: string): StoreState {
  try {
    const raw = fs.readFileSync(filePath, 'utf8')
    const parsed = JSON.parse(raw) as Partial<StoreState>
    return {
      topics: parsed.topics ?? [],
      assets: parsed.assets ?? []
    }
  } catch {
    return { ...defaultState }
  }
}

function getAssetKind(filePath: string): AssetKind {
  return extensionKinds[path.extname(filePath).toLowerCase()] ?? 'other'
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

const storePath = getStorePath()
let state = readState(storePath)

function save(): void {
  fs.writeFileSync(storePath, JSON.stringify(state, null, 2), 'utf8')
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

export function getTopicDetail(topicId: string): TopicDetail {
  return {
    topic: getTopic(topicId),
    assets: state.assets
      .filter((asset) => asset.topicId === topicId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  }
}

export function createTopic(input: CreateTopicInput): Topic {
  const now = new Date().toISOString()
  const topic: Topic = {
    id: crypto.randomUUID(),
    title: input.title.trim(),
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

export function updateAsset(assetId: string, input: UpdateAssetInput): TopicAsset {
  const asset = getAsset(assetId)
  if (input.note !== undefined) asset.note = input.note
  asset.updatedAt = new Date().toISOString()
  save()
  return asset
}

export function deleteAsset(assetId: string): void {
  getAsset(assetId)
  state.assets = state.assets.filter((asset) => asset.id !== assetId)
  save()
}
