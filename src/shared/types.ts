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
}
