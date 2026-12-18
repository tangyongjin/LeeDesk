import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type {
  ContentKind,
  CreateIdeaInput,
  CreateTopicInput,
  UpdateAssetInput,
  UpdateContentInput,
  UpdateIdeaInput,
  UpdateTopicInput
} from '../shared/types'
import type {
  AnalyticsComment,
  AnalyticsOverview,
  AppNotification,
  AppSettingsInfo,
  EnvironmentReadiness,
  ServiceAccountConnectivity,
  CommentRpaCheckInput,
  CommentRpaCheckResult,
  GenerationAsset,
  GenerationAssetKind,
  GenerationRun,
  GenerationWorkspaceInfo,
  GenerationRunInput,
  WbClip, WbCopy, WbPlatform, PublishPackage, PublishChannelInfo, RpaLoginSession } from '../shared/types'

contextBridge.exposeInMainWorld('leedesk', {
  listTopics: () => ipcRenderer.invoke('leedesk:list-topics'),
  getTopic: (topicId: string) => ipcRenderer.invoke('leedesk:get-topic', topicId),
  createTopic: (input: CreateTopicInput) => ipcRenderer.invoke('leedesk:create-topic', input),
  updateTopic: (topicId: string, input: UpdateTopicInput) => ipcRenderer.invoke('leedesk:update-topic', topicId, input),
  deleteTopic: (topicId: string) => ipcRenderer.invoke('leedesk:delete-topic', topicId),

  importFiles: (topicId: string) => ipcRenderer.invoke('leedesk:import-files', topicId),
  importFolder: (topicId: string) => ipcRenderer.invoke('leedesk:import-folder', topicId),
  importDroppedPaths: (topicId: string, paths: string[]) => ipcRenderer.invoke('leedesk:import-dropped-paths', topicId, paths),
  importClipboardImage: (topicId: string) => ipcRenderer.invoke('leedesk:import-clipboard-image', topicId),
  getPathForFile: (file: File) => webUtils.getPathForFile(file),
  addLink: (topicId: string, url: string) => ipcRenderer.invoke('leedesk:add-link', topicId, url),
  updateAsset: (assetId: string, input: UpdateAssetInput) => ipcRenderer.invoke('leedesk:update-asset', assetId, input),
  deleteAsset: (assetId: string) => ipcRenderer.invoke('leedesk:delete-asset', assetId),
  getMissingAssetIds: (topicId: string) => ipcRenderer.invoke('leedesk:get-missing-asset-ids', topicId),
  repairAsset: (assetId: string) => ipcRenderer.invoke('leedesk:repair-asset', assetId),
  revealAsset: (assetPath: string) => ipcRenderer.invoke('leedesk:reveal-asset', assetPath),
  openLink: (url: string) => ipcRenderer.invoke('leedesk:open-link', url),

  listIdeas: () => ipcRenderer.invoke('leedesk:list-ideas'),
  createIdea: (input: CreateIdeaInput) => ipcRenderer.invoke('leedesk:create-idea', input),
  updateIdea: (ideaId: string, input: UpdateIdeaInput) => ipcRenderer.invoke('leedesk:update-idea', ideaId, input),
  deleteIdea: (ideaId: string) => ipcRenderer.invoke('leedesk:delete-idea', ideaId),
  linkIdea: (ideaId: string, topicId: string) => ipcRenderer.invoke('leedesk:link-idea', ideaId, topicId),
  unlinkIdea: (ideaId: string, topicId: string) => ipcRenderer.invoke('leedesk:unlink-idea', ideaId, topicId),

  createOutput: (topicId: string, kind: ContentKind) => ipcRenderer.invoke('leedesk:create-output', topicId, kind),
  updateOutput: (outputId: string, input: UpdateContentInput) => ipcRenderer.invoke('leedesk:update-output', outputId, input),
  deleteOutput: (outputId: string) => ipcRenderer.invoke('leedesk:delete-output', outputId),
  linkOutputAsset: (outputId: string, assetId: string) => ipcRenderer.invoke('leedesk:link-output-asset', outputId, assetId),
  unlinkOutputAsset: (outputId: string, assetId: string) => ipcRenderer.invoke('leedesk:unlink-output-asset', outputId, assetId),

  // 工作台
  wbList: () => ipcRenderer.invoke('wb:list'),
  wbCreate: () => ipcRenderer.invoke('wb:create'),
  wbScanInbox: () => ipcRenderer.invoke('wb:scan-inbox'),
  wbListInbox: () => ipcRenderer.invoke('wb:list-inbox'),
  wbListOutputs: () => ipcRenderer.invoke('wb:list-outputs'),
  wbWorkspaceInfo: () => ipcRenderer.invoke('wb:workspace-info'),
  wbStartMaster: (taskId: string) => ipcRenderer.invoke('wb:start-master', taskId),
  wbSetClips: (taskId: string, clips: WbClip[]) => ipcRenderer.invoke('wb:set-clips', taskId, clips),
  wbRenderClips: (taskId: string) => ipcRenderer.invoke('wb:render-clips', taskId),
  wbGenDrafts: (taskId: string) => ipcRenderer.invoke('wb:gen-drafts', taskId),
  wbSaveCopy: (taskId: string, copy: WbCopy) => ipcRenderer.invoke('wb:save-copy', taskId, copy),
  wbConfirm: (taskId: string) => ipcRenderer.invoke('wb:confirm', taskId),
  wbRetryTask: (taskId: string): Promise<boolean> => ipcRenderer.invoke('wb:retry-task', taskId),
  wbReadTranscript: (taskId: string) => ipcRenderer.invoke('wb:read-transcript', taskId),
  wbReveal: (dirPath: string) => ipcRenderer.invoke('wb:reveal', dirPath),
  wbAnalyticsOverview: (): Promise<AnalyticsOverview> => ipcRenderer.invoke('analytics:overview'),
  wbImportAnalyticsSnapshot: (): Promise<AnalyticsOverview | null> =>
    ipcRenderer.invoke('analytics:import-snapshot'),
  wbExportAnalyticsSnapshot: (): Promise<string | null> =>
    ipcRenderer.invoke('analytics:export-snapshot'),
  wbSuggestCommentReply: (commentId: string, reply: string): Promise<AnalyticsComment> =>
    ipcRenderer.invoke('analytics:suggest-reply', commentId, reply),
  wbConfirmCommentReply: (commentId: string, reply?: string): Promise<AnalyticsComment> =>
    ipcRenderer.invoke('analytics:confirm-reply', commentId, reply),
  wbSendCommentReply: (commentId: string): Promise<AnalyticsComment> =>
    ipcRenderer.invoke('analytics:send-reply', commentId),
  wbCollectAnalyticsRecord: (recordId: string): Promise<AnalyticsOverview> =>
    ipcRenderer.invoke('analytics:collect-browser', recordId),
  wbCollectServiceAccountComments: (recordId: string): Promise<AnalyticsOverview> =>
    ipcRenderer.invoke('analytics:collect-service-comments', recordId),
  wbCollectServiceAccountMetrics: (recordId: string): Promise<AnalyticsOverview> =>
    ipcRenderer.invoke('analytics:collect-service-metrics', recordId),
  wbSkipComment: (commentId: string): Promise<AnalyticsComment> =>
    ipcRenderer.invoke('analytics:skip-comment', commentId),
  wbCheckCommentRpa: (input: CommentRpaCheckInput): Promise<CommentRpaCheckResult> =>
    ipcRenderer.invoke('comments:check-rpa', input),
  wbListGenerationAssets: (): Promise<GenerationAsset[]> => ipcRenderer.invoke('generation:list-assets'),
  wbListGenerationRuns: (): Promise<GenerationRun[]> => ipcRenderer.invoke('generation:list-runs'),
  wbGenerationInfo: (): Promise<GenerationWorkspaceInfo> =>
    ipcRenderer.invoke('generation:info'),
  wbImportGenerationAsset: (input: {
    kind: GenerationAssetKind
    name?: string
    source: string
    license: string
    tags?: string[]
    authorized?: boolean
  }): Promise<GenerationAsset | null> => ipcRenderer.invoke('generation:import-asset', input),
  wbDeleteGenerationAsset: (assetId: string): Promise<boolean> =>
    ipcRenderer.invoke('generation:delete-asset', assetId),
  wbCreateGenerationRun: (input: GenerationRunInput): Promise<GenerationRun> =>
    ipcRenderer.invoke('generation:create', input),
  wbRevealGenerationRun: (runId: string): Promise<boolean> =>
    ipcRenderer.invoke('generation:reveal-run', runId),
  wbListPublishPackages: (): Promise<PublishPackage[]> => ipcRenderer.invoke('publish:list'),
  wbScanPublishPackages: (): Promise<PublishPackage[]> => ipcRenderer.invoke('publish:scan'),
  wbPublishChannels: (): Promise<PublishChannelInfo[]> => ipcRenderer.invoke('publish:channels'),
  wbPublishPackage: (packageId: string, platforms: WbPlatform[], publishMediaPath?: string): Promise<PublishPackage> =>
    ipcRenderer.invoke('publish:start', packageId, platforms, publishMediaPath),
  wbRetryPublishPackage: (packageId: string, publishMediaPath?: string): Promise<PublishPackage | null> =>
    ipcRenderer.invoke('publish:retry-failed', packageId, publishMediaPath),
  wbOpenRpaLogin: (platform: WbPlatform): Promise<RpaLoginSession> =>
    ipcRenderer.invoke('publish:rpa-login', platform),
  wbGetSettings: (): Promise<AppSettingsInfo> => ipcRenderer.invoke('app:get-settings'),
  wbEnvironmentReadiness: (): Promise<EnvironmentReadiness> =>
    ipcRenderer.invoke('app:get-environment-readiness'),
  wbCheckServiceAccountConnectivity: (): Promise<ServiceAccountConnectivity> =>
    ipcRenderer.invoke('app:check-service-account-connectivity'),
  wbUpdateSettings: (patch: { notificationsEnabled?: boolean; openAtLogin?: boolean }): Promise<AppSettingsInfo> =>
    ipcRenderer.invoke('app:update-settings', patch),
  wbSubscribe: (cb: () => void) => {
    const handler = () => cb()
    ipcRenderer.on('wb:tasks-updated', handler)
    return () => { ipcRenderer.removeListener('wb:tasks-updated', handler) }
  },
  wbOnNotificationActivated: (cb: (notification: AppNotification) => void) => {
    const handler = (_event: Electron.IpcRendererEvent, notification: AppNotification): void => {
      cb(notification)
    }
    ipcRenderer.on('app:notification-activated', handler)
    return () => { ipcRenderer.removeListener('app:notification-activated', handler) }
  }
})
