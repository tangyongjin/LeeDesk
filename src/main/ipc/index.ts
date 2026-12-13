import { dialog, ipcMain, shell } from 'electron'
import {
  addLink,
  createContentOutput,
  createIdea,
  createTopic,
  deleteAsset,
  deleteContentOutput,
  deleteIdea,
  deleteTopic,
  getTopicDetail,
  importPaths,
  linkIdeaToTopic,
  listIdeas,
  listTopics,
  unlinkIdeaFromTopic,
  updateAsset,
  updateContentOutput,
  updateIdea,
  updateTopic
} from '../db/store'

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

  ipcMain.handle('leedesk:add-link', (_event, topicId: string, url: string) => addLink(topicId, url))
  ipcMain.handle('leedesk:update-asset', (_event, assetId: string, input) => updateAsset(assetId, input))
  ipcMain.handle('leedesk:delete-asset', (_event, assetId: string) => deleteAsset(assetId))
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
}
