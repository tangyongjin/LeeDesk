import fs from 'node:fs'
import path from 'node:path'
import { app, dialog, ipcMain, shell } from 'electron'
import { getSettingsInfo, updateSettings } from '../settings'
import { collectEnvironmentReadiness } from '../environment/readiness'
import { checkWeChatServiceAccountConnectivity } from '../publish/adapters/wechat'
import {
  addLink,
  createContentOutput,
  createIdea,
  createTopic,
  deleteAsset,
  deleteContentOutput,
  deleteIdea,
  deleteTopic,
  getMissingAssetIds,
  getTopicDetail,
  importClipboardImage,
  importPaths,
  linkIdeaToTopic,
  linkOutputAsset,
  listIdeas,
  listTopics,
  unlinkIdeaFromTopic,
  unlinkOutputAsset,
  repairAsset,
  updateAsset,
  updateContentOutput,
  updateIdea,
  updateTopic
} from '../db/store'
import {
  createGenerationRun,
  deleteGenerationAsset,
  getGenerationWorkspaceInfo,
  importGenerationAsset,
  listGenerationAssets,
  listGenerationRuns
} from '../generation'
import {
  confirmCommentReply,
  getAnalyticsOverview,
  collectBrowserAnalyticsRecord,
  collectServiceAccountComments,
  collectServiceAccountMetrics,
  exportAnalyticsSnapshot,
  importAnalyticsSnapshot,
  skipComment,
  sendCommentReply,
  suggestCommentReply
} from '../analytics'
import {
  confirmTask,
  createTask,
  genDrafts,
  getTask,
  getWorkspaceInfo,
  listInbox,
  listOutputs,
  listTasks,
  loadTasks,
  readTranscript,
  renderClips,
  retryTask,
  saveCopy,
  scanInbox,
  setClips,
  startMaster
} from '../workbench'
import {
  getPublishChannelInfo,
  listPublishPackages,
  publishPackage,
  retryFailedPublishPackage,
  scanPublishPackages
} from '../publish'
import { closeRpaLoginSessions, openRpaLogin } from '../publish/adapters/rpa'
import { checkBrowserCommentRpaConfig } from '../comments/adapters/browser'
import type {
  AnalyticsSnapshot,
  AppSettings,
  CommentRpaCheckInput,
  GenerationAssetKind,
  WbClip,
  WbCopy,
  WbPlatform
} from '../../shared/types'

export function registerIpc(): void {
  ipcMain.handle('leedesk:list-topics', () => listTopics())
  ipcMain.handle('leedesk:get-topic', (_event, topicId: string) => getTopicDetail(topicId))
  ipcMain.handle('leedesk:create-topic', (_event, input) => createTopic(input))
  ipcMain.handle('leedesk:update-topic', (_event, topicId: string, input) => updateTopic(topicId, input))
  ipcMain.handle('leedesk:delete-topic', (_event, topicId: string) => deleteTopic(topicId))

  ipcMain.handle('leedesk:import-files', async (_event, topicId: string) => {
    const result = await dialog.showOpenDialog({
      title: '导入素材文件',
      properties: ['openFile', 'multiSelections']
    })
    if (result.canceled) return []
    return importPaths(topicId, result.filePaths)
  })

  ipcMain.handle('leedesk:import-folder', async (_event, topicId: string) => {
    const result = await dialog.showOpenDialog({
      title: '导入素材文件夹',
      properties: ['openDirectory']
    })
    if (result.canceled) return []
    return importPaths(topicId, result.filePaths)
  })

  ipcMain.handle('leedesk:import-dropped-paths', (_event, topicId: string, paths: string[]) => {
    const validPaths = (Array.isArray(paths) ? paths : [])
      .filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    return importPaths(topicId, validPaths)
  })

  ipcMain.handle('leedesk:import-clipboard-image', (_event, topicId: string) => importClipboardImage(topicId))
  ipcMain.handle('leedesk:add-link', (_event, topicId: string, url: string) => addLink(topicId, url))
  ipcMain.handle('leedesk:update-asset', (_event, assetId: string, input) => updateAsset(assetId, input))
  ipcMain.handle('leedesk:delete-asset', (_event, assetId: string) => deleteAsset(assetId))
  ipcMain.handle('leedesk:get-missing-asset-ids', (_event, topicId: string) => getMissingAssetIds(topicId))
  ipcMain.handle('leedesk:repair-asset', async (_event, assetId: string) => {
    const result = await dialog.showOpenDialog({
      title: '选择替换文件',
      properties: ['openFile']
    })
    if (result.canceled || result.filePaths[0] === undefined) return null
    return repairAsset(assetId, result.filePaths[0])
  })
  ipcMain.handle('leedesk:reveal-asset', (_event, assetPath: string) => {
    shell.showItemInFolder(assetPath)
    return true
  })
  ipcMain.handle('leedesk:open-link', (_event, url: string) => {
    void shell.openExternal(url)
    return true
  })

  ipcMain.handle('leedesk:list-ideas', () => listIdeas())
  ipcMain.handle('leedesk:create-idea', (_event, input) => createIdea(input))
  ipcMain.handle('leedesk:update-idea', (_event, ideaId: string, input) => updateIdea(ideaId, input))
  ipcMain.handle('leedesk:delete-idea', (_event, ideaId: string) => deleteIdea(ideaId))
  ipcMain.handle('leedesk:link-idea', (_event, ideaId: string, topicId: string) => linkIdeaToTopic(ideaId, topicId))
  ipcMain.handle('leedesk:unlink-idea', (_event, ideaId: string, topicId: string) => unlinkIdeaFromTopic(ideaId, topicId))

  ipcMain.handle('leedesk:create-output', (_event, topicId: string, kind) => createContentOutput(topicId, kind))
  ipcMain.handle('leedesk:update-output', (_event, outputId: string, input) => updateContentOutput(outputId, input))
  ipcMain.handle('leedesk:delete-output', (_event, outputId: string) => deleteContentOutput(outputId))
  ipcMain.handle('leedesk:link-output-asset', (_event, outputId: string, assetId: string) => linkOutputAsset(outputId, assetId))
  ipcMain.handle('leedesk:unlink-output-asset', (_event, outputId: string, assetId: string) => unlinkOutputAsset(outputId, assetId))

  // ===== 视频播客工作台 =====
  loadTasks()

  ipcMain.handle('wb:list', () => listTasks())

  ipcMain.handle('wb:create', async () => {
    const result = await dialog.showOpenDialog({
      title: '选择音视频素材',
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: '音视频', extensions: ['mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi', 'mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg', 'opus'] }
      ]
    })
    if (result.canceled) return []
    const created = result.filePaths
      .map((p) => createTask(p))
      .filter((t): t is NonNullable<typeof t> => t !== null)
    return created
  })

  ipcMain.handle('wb:scan-inbox', () => scanInbox())
  ipcMain.handle('wb:list-inbox', () => listInbox())
  ipcMain.handle('wb:list-outputs', () => listOutputs())
  ipcMain.handle('wb:workspace-info', () => getWorkspaceInfo())

  ipcMain.handle('wb:start-master', (_event, taskId: string) => {
    const task = getTask(taskId)
    if (task && !task.hasVideo) startMaster(task)
    return true
  })

  ipcMain.handle('wb:set-clips', (_event, taskId: string, clips: WbClip[]) => {
    const task = getTask(taskId)
    if (task) setClips(task, clips)
    return true
  })

  ipcMain.handle('wb:render-clips', (_event, taskId: string) => {
    const task = getTask(taskId)
    if (task) renderClips(task)
    return true
  })

  ipcMain.handle('wb:gen-drafts', (_event, taskId: string) => {
    const task = getTask(taskId)
    if (task) genDrafts(task)
    return true
  })

  ipcMain.handle('wb:save-copy', (_event, taskId: string, copy: WbCopy) => {
    const task = getTask(taskId)
    if (task) saveCopy(task, copy)
    return true
  })

  ipcMain.handle('wb:retry-task', (_event, taskId: string) => {
    const task = getTask(taskId)
    return task ? retryTask(task) : false
  })

  ipcMain.handle('wb:confirm', (_event, taskId: string) => {
    const task = getTask(taskId)
    if (task) confirmTask(task)
    return true
  })

  ipcMain.handle('wb:read-transcript', (_event, taskId: string) => {
    const task = getTask(taskId)
    return task ? readTranscript(task) : ''
  })

  ipcMain.handle('wb:reveal', (_event, dirPath: string) => {
    shell.openPath(dirPath)
    return true
  })

  // ===== 数据运营 =====
  ipcMain.handle('analytics:overview', () => getAnalyticsOverview())
  ipcMain.handle('analytics:import-snapshot', async () => {
    const result = await dialog.showOpenDialog({
      title: '导入平台数据快照',
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf-8')) as AnalyticsSnapshot
    return importAnalyticsSnapshot(raw)
  })
  ipcMain.handle('analytics:export-snapshot', async () => {
    const result = await dialog.showSaveDialog({
      title: '导出平台数据快照',
      defaultPath: `analytics-snapshot-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    })
    if (result.canceled || !result.filePath) return null
    if (!result.filePath.toLowerCase().endsWith('.json')) {
      throw new Error('数据快照必须保存为 .json 文件')
    }
    const snapshot = exportAnalyticsSnapshot()
    const tempPath = `${result.filePath}.tmp-${process.pid}-${Date.now()}`
    fs.mkdirSync(path.dirname(result.filePath), { recursive: true })
    fs.writeFileSync(tempPath, `${JSON.stringify(snapshot, null, 2)}\n`, { encoding: 'utf-8', mode: 0o600 })
    fs.renameSync(tempPath, result.filePath)
    return result.filePath
  })

  ipcMain.handle('analytics:suggest-reply', (_event, commentId: string, reply: string) =>
    suggestCommentReply(commentId, reply))
  ipcMain.handle('analytics:confirm-reply', (_event, commentId: string, reply?: string) =>
    confirmCommentReply(commentId, reply))
  ipcMain.handle('analytics:skip-comment', (_event, commentId: string) => skipComment(commentId))
  ipcMain.handle('analytics:send-reply', (_event, commentId: string) => sendCommentReply(commentId))
  ipcMain.handle('analytics:collect-browser', (_event, recordId: string) =>
    collectBrowserAnalyticsRecord(recordId))
  ipcMain.handle('analytics:collect-service-comments', (_event, recordId: string) =>
    collectServiceAccountComments(recordId))
  ipcMain.handle('analytics:collect-service-metrics', (_event, recordId: string) =>
    collectServiceAccountMetrics(recordId))
  ipcMain.handle('comments:check-rpa', (_event, input: CommentRpaCheckInput) =>
    checkBrowserCommentRpaConfig(input.platform, input))

  // ===== 生成增强 =====
  ipcMain.handle('generation:list-assets', () => listGenerationAssets())
  ipcMain.handle('generation:list-runs', () => listGenerationRuns())
  ipcMain.handle('generation:info', () => getGenerationWorkspaceInfo())
  ipcMain.handle('generation:import-asset', async (_event, input) => {
    const kind = input?.kind as GenerationAssetKind
    const result = await dialog.showOpenDialog({
      title: kind === 'presenter' ? '选择真人出镜素材' : '选择生成素材',
      properties: ['openFile'],
      filters: [
        { name: '图片 / 视频 / 音频', extensions: ['png', 'jpg', 'jpeg', 'webp', 'mp4', 'mov', 'mkv', 'webm', 'm4v', 'avi'] }
      ]
    })
    if (result.canceled || result.filePaths.length === 0) return null
    return importGenerationAsset({
      sourcePath: result.filePaths[0],
      kind,
      name: input?.name,
      source: input?.source,
      license: input?.license,
      tags: Array.isArray(input?.tags) ? input.tags : String(input?.tags ?? '').split(/[,，#\s]+/).filter(Boolean),
      authorized: input?.authorized === true
    })
  })
  ipcMain.handle('generation:delete-asset', (_event, assetId: string) => {
    deleteGenerationAsset(assetId)
    return true
  })
  ipcMain.handle('generation:create', (_event, input) => createGenerationRun(input))
  ipcMain.handle('generation:reveal-run', async (_event, runId: string) => {
    const run = listGenerationRuns().find((item) => item.id === runId)
    if (run) await shell.openPath(run.outputPath)
    return true
  })

  // ===== 桌面通知与设置 =====
  ipcMain.handle('app:get-settings', () => getSettingsInfo())
  ipcMain.handle('app:get-environment-readiness', () => collectEnvironmentReadiness())
  ipcMain.handle('app:check-service-account-connectivity', async () => {
    try {
      const result = await checkWeChatServiceAccountConnectivity()
      return { ok: true, apiBase: result.apiBase, tokenExpiresAt: result.tokenExpiresAt }
    } catch (error: unknown) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) }
    }
  })
  ipcMain.handle('app:update-settings', (_event, patch: Partial<AppSettings>) => {
    const result = updateSettings(patch)
    app.setLoginItemSettings({ openAtLogin: result.settings.openAtLogin })
    return result
  })

  // ===== 二期发布基础 =====
  ipcMain.handle('publish:list', () => listPublishPackages())
  ipcMain.handle('publish:scan', () => scanPublishPackages())
  ipcMain.handle('publish:channels', () => getPublishChannelInfo())
  ipcMain.handle('publish:start', (_event, packageId: string, platforms: WbPlatform[], publishMediaPath?: string) => {
    return publishPackage(packageId, platforms, publishMediaPath)
  })
  ipcMain.handle('publish:retry-failed', (_event, packageId: string, publishMediaPath?: string) =>
    retryFailedPublishPackage(packageId, publishMediaPath))
  ipcMain.handle('publish:rpa-login', (_event, platform: WbPlatform) => openRpaLogin(platform))
}
