export type TopicStatus =
  | 'idea'
  | 'collecting'
  | 'ready'
  | 'produced'
  | 'archived'

export type AssetKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'document'
  | 'link'
  | 'other'

export type ContentKind = 'short_video' | 'podcast'

export type LinkMetadataStatus = 'fetched' | 'incomplete' | 'manual'

export interface Topic {
  id: string
  title: string
  note: string
  status: TopicStatus
  createdAt: string
  updatedAt: string
}

export interface TopicAsset {
  id: string
  topicId: string
  name: string
  path: string
  kind: AssetKind
  size: number
  note: string
  url?: string
  summary?: string
  metadataStatus?: LinkMetadataStatus
  tags: string[]
  createdAt: string
  updatedAt: string
}

export interface Inspiration {
  id: string
  text: string
  topicIds: string[]
  createdAt: string
  updatedAt: string
}

export interface ContentOutput {
  id: string
  topicId: string
  kind: ContentKind
  title: string
  script: string
  storyboard: string
  coverNote: string
  outline: string
  talkingPoints: string
  showNotes: string
  assetIds: string[]
  createdAt: string
  updatedAt: string
}

export interface TopicDetail {
  topic: Topic
  assets: TopicAsset[]
  outputs: ContentOutput[]
  ideas: Inspiration[]
}

export interface CreateTopicInput {
  title: string
  note?: string
}

export interface UpdateTopicInput {
  title?: string
  note?: string
  status?: TopicStatus
}

export interface UpdateAssetInput {
  note?: string
  title?: string
  summary?: string
  metadataStatus?: LinkMetadataStatus
  tags?: string[]
}

export interface CreateIdeaInput {
  text: string
}

export interface UpdateIdeaInput {
  text?: string
}

export interface UpdateContentInput {
  title?: string
  script?: string
  storyboard?: string
  coverNote?: string
  outline?: string
  talkingPoints?: string
  showNotes?: string
}

export interface LinkMetadata {
  url: string
  title: string
  summary: string
  metadataStatus: Exclude<LinkMetadataStatus, 'manual'>
}

// ===== 视频播客工作台 =====
export type GenerationAssetKind = 'digital_human' | 'broll' | 'presenter'

export type GenerationMode = 'digital_human' | 'broll' | 'presenter'

export interface GenerationAsset {
  id: string
  kind: GenerationAssetKind
  name: string
  path: string
  originalSource: string
  license: string
  tags: string[]
  authorized: boolean
  createdAt: string
}

export interface GenerationRun {
  id: string
  taskId: string
  taskName: string
  mode: GenerationMode
  outputPath: string
  sourcePath: string
  assetIds: string[]
  status: 'succeeded' | 'failed'
  message?: string
  createdAt: string
}

export interface GenerationWorkspaceInfo {
  workspace: string
  registryFile: string
  assetsDir: string
  assets: number
  runs: number
}

export interface GenerationRunInput {
  taskId: string
  taskName: string
  taskDir: string
  sourcePath: string
  audioPath?: string
  textPrompt?: string
  mode: GenerationMode
  assetIds: string[]
}


export type WbStepStatus = 'pending' | 'running' | 'done' | 'failed' | 'skipped'

export interface WbStep {
  status: WbStepStatus
  log?: string
}

export interface WbClip {
  index: number
  title: string
  start: number
  end: number
  reason?: string
  file?: string
}

export interface WbCopyDoc {
  title: string
  body: string
  tags: string
  cover: string
}

export type WbPlatform = 'douyin' | 'xiaohongshu' | 'shipinhao' | 'fuwuhao'

export type WbCopy = Record<WbPlatform, WbCopyDoc>

export type WbTaskStatus = 'running' | 'ready' | 'confirmed' | 'failed'

export interface WorkbenchTask {
  id: string
  name: string
  sourcePath: string
  dir: string
  hasVideo: boolean
  status: WbTaskStatus
  steps: {
    transcribe: WbStep
    master: WbStep
    clips: WbStep
    drafts: WbStep
  }
  transcriptPath?: string
  masterPath?: string
  clips: WbClip[]
  copy: WbCopy
  createdAt: string
  updatedAt: string
}

export interface WbMaterialFile {
  name: string
  path: string
  size: number
  extension: string
  recognized: boolean
  hasVideo: boolean
  updatedAt: string
}

export interface WbOutputFile {
  name: string
  path: string
  size: number
  kind: 'video' | 'audio' | 'document' | 'json' | 'other'
  updatedAt: string
}

export interface WbOutputGroup {
  name: string
  path: string
  updatedAt: string
  files: WbOutputFile[]
}

export interface WbWorkspaceInfo {
  workspace: string
  inbox: string
  output: string
  tasksFile: string
  runningCount: number
  readyCount: number
}

// ===== 发布自动化（二期基础） =====

export type PublishStatus = 'pending' | 'running' | 'succeeded' | 'failed'

export type PublishChannel = 'wechat_service_api' | 'browser_rpa'

export interface PublishChannelState {
  channel: PublishChannel
  status: PublishStatus
  url?: string
  message?: string
  startedAt?: string
  completedAt?: string
}

export interface PublishChannelInfo {
  platform: WbPlatform
  channel: PublishChannel
  implemented: boolean
  configured: boolean
}

export interface PublishPackage {
  id: string
  taskId?: string
  name: string
  dir: string
  mediaPath: string
  mediaType: 'master' | 'source'
  transcriptPath?: string
  clips: WbClip[]
  copy: WbCopy
  confirmedAt: string
  status: PublishStatus
  platforms: Record<WbPlatform, PublishChannelState>
  createdAt: string
  updatedAt: string
}

export interface PublishWorkspaceInfo {
  workspace: string
  packagesFile: string
  count: number
}

export const emptyWbCopy: WbCopy = {
  douyin: { title: '', body: '', tags: '', cover: '' },
  xiaohongshu: { title: '', body: '', tags: '', cover: '' },
  shipinhao: { title: '', body: '', tags: '', cover: '' },
  fuwuhao: { title: '', body: '', tags: '', cover: '' }
}
