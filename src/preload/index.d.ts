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
  UpdateTopicInput
} from '../shared/types'

export interface LeeDeskAPI {
  listTopics: () => Promise<Topic[]>
  getTopic: (topicId: string) => Promise<TopicDetail>
  createTopic: (input: CreateTopicInput) => Promise<Topic>
  updateTopic: (topicId: string, input: UpdateTopicInput) => Promise<Topic>
  deleteTopic: (topicId: string) => Promise<void>

  importFiles: (topicId: string) => Promise<TopicAsset[]>
  importFolder: (topicId: string) => Promise<TopicAsset[]>
  addLink: (topicId: string, url: string) => Promise<TopicAsset>
  updateAsset: (assetId: string, input: UpdateAssetInput) => Promise<TopicAsset>
  deleteAsset: (assetId: string) => Promise<void>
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
}
