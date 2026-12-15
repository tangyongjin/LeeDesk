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
export interface AnalyticsMetrics {
  views: number
  likes: number
  comments: number
  shares: number
  saves: number
  clicks: number
  conversions: number
  revenue: number
}

export type AnalyticsSource = 'manual_import' | 'platform_api' | 'browser_rpa'

export interface AnalyticsRecord {
  id: string
  platform: WbPlatform
  packageId?: string
  taskId?: string
  contentTitle: string
  contentUrl?: string
  externalContentId?: string
  publishedAt: string
  capturedAt: string
  source: AnalyticsSource
  metrics: AnalyticsMetrics
}

export type AnalyticsCommentStatus = 'pending' | 'suggested' | 'confirmed' | 'sent' | 'skipped'

export interface AnalyticsComment {
  id: string
  platform: WbPlatform
  packageId?: string
  contentId?: string
  author: string
  text: string
  replySuggestion?: string
  externalCommentId?: string
  status: AnalyticsCommentStatus
  confirmedReply?: string
  confirmedAt?: string
  sentAt?: string
  createdAt: string
}

export interface AnalyticsAccountStatus {
  platform: WbPlatform
  accountName: string
  loginValid: boolean
  loginCheckedAt: string
  publishQuotaUsed: number
  publishQuotaLimit: number
  qualificationName?: string
  qualificationExpiresAt?: string
  message?: string
  updatedAt: string
}

export interface AnalyticsSnapshot {
  metrics?: AnalyticsRecord[]
  comments?: AnalyticsComment[]
  accounts?: AnalyticsAccountStatus[]
}

export interface CommentRpaCheckInput {
  platform: Exclude<WbPlatform, 'fuwuhao'>
  externalCommentId?: string
  contentId?: string
}

export interface CommentRpaCheckResult {
  platform: Exclude<WbPlatform, 'fuwuhao'>
  url: string
  replyInputSelector: string
  submitSelector: string
  successSelector: string
  message: string
}

export interface AnalyticsSummary {
  metrics: AnalyticsMetrics
  posts: number
  byPlatform: Record<WbPlatform, AnalyticsMetrics & { posts: number }>
  comments: {
    total: number
    pending: number
    suggested: number
    confirmed: number
    sent: number
  }
  accounts: {
    total: number
    loginInvalid: number
    quotaExhausted: number
    qualificationExpiring: number
  }
}

export interface AnalyticsWorkspaceInfo {
  workspace: string
  metricsFile: string
  commentsFile: string
  accountsFile: string
  records: number
  comments: number
  accounts: number
}

export interface AnalyticsOverview {
  info: AnalyticsWorkspaceInfo
  records: AnalyticsRecord[]
  comments: AnalyticsComment[]
  accounts: AnalyticsAccountStatus[]
  summary: AnalyticsSummary
}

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

export type DigitalHumanProviderStatus = 'unconfigured' | 'ready' | 'invalid'

export type DigitalHumanProviderKind = 'command' | 'd_id'

export interface DigitalHumanProviderInfo {
  status: DigitalHumanProviderStatus
  name: string
  configFile: string
  provider?: DigitalHumanProviderKind
  command?: string
  message?: string
}

export interface GenerationWorkspaceInfo {
  workspace: string
  registryFile: string
  assetsDir: string
  assets: number
  runs: number
  digitalHuman: DigitalHumanProviderInfo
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
  autoPersona?: boolean
  personaQuery?: string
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

export interface RpaLoginSession {
  platform: WbPlatform
  profilePath: string
  message: string
}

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

// ===== 桌面通知与设置 =====

export type AppNotificationKind = 'task-ready' | 'task-failed' | 'publish-result'

export type AppNotificationTarget =
  | { type: 'task'; id: string }
  | { type: 'publish'; id: string }

export interface AppNotification {
  kind: AppNotificationKind
  title: string
  body: string
  target?: AppNotificationTarget
}

export interface AppSettings {
  notificationsEnabled: boolean
  openAtLogin: boolean
}

export type EnvironmentCheckStatus = 'ready' | 'attention' | 'blocked'

export interface EnvironmentCheck {
  id: string
  label: string
  status: EnvironmentCheckStatus
  detail: string
  remediation?: string
}

export interface EnvironmentReadiness {
  ready: boolean
  checks: EnvironmentCheck[]
}

export interface ServiceAccountConnectivity {
  ok: boolean
  apiBase?: string
  tokenExpiresAt?: string
  message?: string
}

export interface AppSettingsInfo {
  settingsFile: string
  settings: AppSettings
}

export const emptyWbCopy: WbCopy = {
  douyin: { title: '', body: '', tags: '', cover: '' },
  xiaohongshu: { title: '', body: '', tags: '', cover: '' },
  shipinhao: { title: '', body: '', tags: '', cover: '' },
  fuwuhao: { title: '', body: '', tags: '', cover: '' }
}
