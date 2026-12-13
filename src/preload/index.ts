import { contextBridge, ipcRenderer } from 'electron'
import type { CreateTopicInput, UpdateAssetInput, UpdateTopicInput } from '../shared/types'

contextBridge.exposeInMainWorld('leedesk', {
  listTopics: () => ipcRenderer.invoke('leedesk:list-topics'),
  getTopic: (topicId: string) => ipcRenderer.invoke('leedesk:get-topic', topicId),
  createTopic: (input: CreateTopicInput) => ipcRenderer.invoke('leedesk:create-topic', input),
  updateTopic: (topicId: string, input: UpdateTopicInput) => ipcRenderer.invoke('leedesk:update-topic', topicId, input),
  deleteTopic: (topicId: string) => ipcRenderer.invoke('leedesk:delete-topic', topicId),
  importFiles: (topicId: string) => ipcRenderer.invoke('leedesk:import-files', topicId),
  importFolder: (topicId: string) => ipcRenderer.invoke('leedesk:import-folder', topicId),
  updateAsset: (assetId: string, input: UpdateAssetInput) => ipcRenderer.invoke('leedesk:update-asset', assetId, input),
  deleteAsset: (assetId: string) => ipcRenderer.invoke('leedesk:delete-asset', assetId),
  revealAsset: (assetPath: string) => ipcRenderer.invoke('leedesk:reveal-asset', assetPath)
})
