import { contextBridge, ipcRenderer } from 'electron'
import type {
  ContentKind,
  CreateIdeaInput,
  CreateTopicInput,
  UpdateAssetInput,
  UpdateContentInput,
  UpdateIdeaInput,
  UpdateTopicInput
} from '../shared/types'

contextBridge.exposeInMainWorld('leedesk', {
  listTopics: () => ipcRenderer.invoke('leedesk:list-topics'),
  getTopic: (topicId: string) => ipcRenderer.invoke('leedesk:get-topic', topicId),
  createTopic: (input: CreateTopicInput) => ipcRenderer.invoke('leedesk:create-topic', input),
  updateTopic: (topicId: string, input: UpdateTopicInput) => ipcRenderer.invoke('leedesk:update-topic', topicId, input),
  deleteTopic: (topicId: string) => ipcRenderer.invoke('leedesk:delete-topic', topicId),

  importFiles: (topicId: string) => ipcRenderer.invoke('leedesk:import-files', topicId),
  importFolder: (topicId: string) => ipcRenderer.invoke('leedesk:import-folder', topicId),
  addLink: (topicId: string, url: string) => ipcRenderer.invoke('leedesk:add-link', topicId, url),
  updateAsset: (assetId: string, input: UpdateAssetInput) => ipcRenderer.invoke('leedesk:update-asset', assetId, input),
  deleteAsset: (assetId: string) => ipcRenderer.invoke('leedesk:delete-asset', assetId),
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
  deleteOutput: (outputId: string) => ipcRenderer.invoke('leedesk:delete-output', outputId)
})
