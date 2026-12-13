import { BrowserWindow, dialog, ipcMain, shell } from 'electron'
import {
  createTopic,
  deleteAsset,
  deleteTopic,
  getTopicDetail,
  importPaths,
  listTopics,
  updateAsset,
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

  ipcMain.handle('leedesk:update-asset', (_event, assetId: string, input) => updateAsset(assetId, input))

  ipcMain.handle('leedesk:delete-asset', (_event, assetId: string) => deleteAsset(assetId))

  ipcMain.handle('leedesk:reveal-asset', (_event, assetPath: string) => {
    shell.showItemInFolder(assetPath)
    return true
  })
}
