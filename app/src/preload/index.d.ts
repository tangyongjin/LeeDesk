import type {
  ContentKind,
  ContentOutput,
  CreateIdeaInput,
  CreateTopicInput,
  Inspiration,
  Topic,
  TopicAsset,
  TopicDetail,
  UpdateAssetInput,
  UpdateContentInput,
  UpdateIdeaInput,
  UpdateTopicInput,
  AnalyticsComment,
  AnalyticsOverview,
  CommentRpaCheckInput,
  CommentRpaCheckResult,
  GenerationAsset,
  GenerationAssetKind,
  GenerationRun,
  GenerationWorkspaceInfo,
  GenerationRunInput,
  PublishChannelInfo,
  PublishPackage,
  RpaLoginSession,
  AppSettingsInfo,
  EnvironmentReadiness,
  ServiceAccountConnectivity,
  WbClip,
  WbCopy,
  WbMaterialFile,
  WbOutputGroup,
  WbPlatform,
  WbWorkspaceInfo,
  WorkbenchTask
} from '../shared/types'

export interface LeeDeskAPI {
  listTopics: () => Promise<Topic[]>
  getTopic: (topicId: string) => Promise<TopicDetail>
  createTopic: (input: CreateTopicInput) => Promise<Topic>
  updateTopic: (topicId: string, input: UpdateTopicInput) => Promise<Topic>
  deleteTopic: (topicId: string) => Promise<void>

  importFiles: (topicId: string) => Promise<TopicAsset[]>
  importFolder: (topicId: string) => Promise<TopicAsset[]>
  importDroppedPaths: (topicId: string, paths: string[]) => Promise<TopicAsset[]>
  importClipboardImage: (topicId: string) => Promise<TopicAsset>
  getPathForFile: (file: File) => string
  addLink: (topicId: string, url: string) => Promise<TopicAsset>
  updateAsset: (assetId: string, input: UpdateAssetInput) => Promise<TopicAsset>
  deleteAsset: (assetId: string) => Promise<void>
  getMissingAssetIds: (topicId: string) => Promise<string[]>
  repairAsset: (assetId: string) => Promise<TopicAsset | null>
  revealAsset: (assetPath: string) => Promise<boolean>
  openLink: (url: string) => Promise<boolean>

  listIdeas: () => Promise<Inspiration[]>
  createIdea: (input: CreateIdeaInput) => Promise<Inspiration>
  updateIdea: (ideaId: string, input: UpdateIdeaInput) => Promise<Inspiration>
  deleteIdea: (ideaId: string) => Promise<void>
  linkIdea: (ideaId: string, topicId: string) => Promise<Inspiration>
  unlinkIdea: (ideaId: string, topicId: string) => Promise<Inspiration>

  createOutput: (topicId: string, kind: ContentKind) => Promise<ContentOutput>
  updateOutput: (outputId: string, input: UpdateContentInput) => Promise<ContentOutput>
  deleteOutput: (outputId: string) => Promise<void>
  linkOutputAsset: (outputId: string, assetId: string) => Promise<ContentOutput>
  unlinkOutputAsset: (outputId: string, assetId: string) => Promise<ContentOutput>

  // 工作台
  wbList: () => Promise<WorkbenchTask[]>
  wbCreate: () => Promise<WorkbenchTask[]>
  wbScanInbox: () => Promise<WorkbenchTask[]>
  wbListInbox: () => Promise<WbMaterialFile[]>
  wbListOutputs: () => Promise<WbOutputGroup[]>
  wbWorkspaceInfo: () => Promise<WbWorkspaceInfo>
  wbStartMaster: (taskId: string) => Promise<boolean>
  wbSetClips: (taskId: string, clips: WbClip[]) => Promise<boolean>
  wbRenderClips: (taskId: string) => Promise<boolean>
  wbGenDrafts: (taskId: string) => Promise<boolean>
  wbSaveCopy: (taskId: string, copy: WbCopy) => Promise<boolean>
  wbConfirm: (taskId: string) => Promise<boolean>
  wbReadTranscript: (taskId: string) => Promise<string>
  wbReveal: (dirPath: string) => Promise<boolean>
  wbAnalyticsOverview: () => Promise<AnalyticsOverview>
  wbImportAnalyticsSnapshot: () => Promise<AnalyticsOverview | null>
  wbExportAnalyticsSnapshot: () => Promise<string | null>
  wbSuggestCommentReply: (commentId: string, reply: string) => Promise<AnalyticsComment>
  wbConfirmCommentReply: (commentId: string, reply?: string) => Promise<AnalyticsComment>
  wbSendCommentReply: (commentId: string) => Promise<AnalyticsComment>
  wbCollectAnalyticsRecord: (recordId: string) => Promise<AnalyticsOverview>
  wbCollectServiceAccountComments: (recordId: string) => Promise<AnalyticsOverview>
  wbCollectServiceAccountMetrics: (recordId: string) => Promise<AnalyticsOverview>
  wbSkipComment: (commentId: string) => Promise<AnalyticsComment>
  wbCheckCommentRpa: (input: CommentRpaCheckInput) => Promise<CommentRpaCheckResult>
  wbListGenerationAssets: () => Promise<GenerationAsset[]>
  wbListGenerationRuns: () => Promise<GenerationRun[]>
  wbGenerationInfo: () => Promise<GenerationWorkspaceInfo>
  wbImportGenerationAsset: (input: {
    kind: GenerationAssetKind
    name?: string
    source: string
    license: string
    tags?: string[]
    authorized?: boolean
  }) => Promise<GenerationAsset | null>
  wbDeleteGenerationAsset: (assetId: string) => Promise<boolean>
  wbCreateGenerationRun: (input: GenerationRunInput) => Promise<GenerationRun>
  wbRevealGenerationRun: (runId: string) => Promise<boolean>
  wbListPublishPackages: () => Promise<PublishPackage[]>
  wbScanPublishPackages: () => Promise<PublishPackage[]>
  wbPublishChannels: () => Promise<PublishChannelInfo[]>
  wbPublishPackage: (packageId: string, platforms: WbPlatform[], publishMediaPath?: string) => Promise<PublishPackage>
  wbOpenRpaLogin: (platform: WbPlatform) => Promise<RpaLoginSession>
  wbGetSettings: () => Promise<AppSettingsInfo>
  wbEnvironmentReadiness: () => Promise<EnvironmentReadiness>
  wbCheckServiceAccountConnectivity: () => Promise<ServiceAccountConnectivity>
  wbUpdateSettings: (patch: {
    notificationsEnabled?: boolean
    openAtLogin?: boolean
  }) => Promise<AppSettingsInfo>
  wbSubscribe: (cb: () => void) => () => void
}
