export type TopicStatus =
  | 'idea'
  | 'collecting'
  | 'ready'
  | 'produced'
  | 'archived'

export type AssetKind = 'image' | 'video' | 'audio' | 'document' | 'other'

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
  createdAt: string
  updatedAt: string
}

export interface TopicDetail {
  topic: Topic
  assets: TopicAsset[]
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
