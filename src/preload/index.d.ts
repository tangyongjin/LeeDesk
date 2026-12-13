import type { CreateTopicInput, Topic, TopicAsset, TopicDetail, UpdateAssetInput, UpdateTopicInput } from '../shared/types'

export interface LeeDeskAPI {
  listTopics: () => Promise<Topic[]>
  getTopic: (topicId: string) => Promise<TopicDetail>
  createTopic: (input: CreateTopicInput) => Promise<Topic>
  updateTopic: (topicId: string, input: UpdateTopicInput) => Promise<Topic>
  deleteTopic: (topicId: string) => Promise<void>
  importFiles: (topicId: string) => Promise<TopicAsset[]>
  importFolder: (topicId: string) => Promise<TopicAsset[]>
  updateAsset: (assetId: string, input: UpdateAssetInput) => Promise<TopicAsset>
  deleteAsset: (assetId: string) => Promise<void>
  revealAsset: (assetPath: string) => Promise<boolean>
}
