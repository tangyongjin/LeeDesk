import { useCallback, useEffect, useMemo, useState } from 'react'
import type { Topic, TopicAsset, TopicDetail, TopicStatus } from '../../shared/types'

const statusOptions: Array<{ value: TopicStatus; label: string }> = [
  { value: 'idea', label: '灵感' },
  { value: 'collecting', label: '素材收集中' },
  { value: 'ready', label: '准备创作' },
  { value: 'produced', label: '已产出' },
  { value: 'archived', label: '归档' }
]

const kindLabels: Record<TopicAsset['kind'], string> = {
  image: '图片',
  video: '视频',
  audio: '音频',
  document: '文档',
  other: '其他'
}

function formatBytes(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
}

function assetUrl(assetPath: string): string {
  return `asset://local/${encodeURIComponent(assetPath)}`
}

function App(): JSX.Element {
  const [topics, setTopics] = useState<Topic[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<TopicDetail | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | TopicStatus>('all')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newNote, setNewNote] = useState('')
  const [loading, setLoading] = useState(true)

  const api = window.leedesk

  const loadTopics = useCallback(async (preferredId?: string) => {
    const nextTopics = await api.listTopics()
    setTopics(nextTopics)
    setSelectedId((current) => {
      const nextId = preferredId ?? current
      if (nextId && nextTopics.some((topic: Topic) => topic.id === nextId)) return nextId
      return nextTopics[0]?.id ?? null
    })
    setLoading(false)
  }, [api])

  const loadDetail = useCallback(async (topicId: string) => {
    const nextDetail = await api.getTopic(topicId)
    setDetail(nextDetail)
  }, [api])

  useEffect(() => {
    void loadTopics()
  }, [loadTopics])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      return
    }
    void loadDetail(selectedId)
  }, [selectedId, loadDetail])

  const filteredTopics = useMemo(() => {
    const query = search.trim().toLowerCase()
    return topics.filter((topic) => {
      const statusMatch = statusFilter === 'all' || topic.status === statusFilter
      const searchMatch = query === '' || topic.title.toLowerCase().includes(query)
      return statusMatch && searchMatch
    })
  }, [topics, statusFilter, search])

  async function handleCreate(): Promise<void> {
    if (newTitle.trim() === '') return
    const topic = await api.createTopic({ title: newTitle, note: newNote })
    setNewTitle('')
    setNewNote('')
    setCreating(false)
    await loadTopics(topic.id)
  }

  async function handleStatusChange(status: TopicStatus): Promise<void> {
    if (!detail) return
    const topic = await api.updateTopic(detail.topic.id, { status })
    setDetail({ ...detail, topic })
    await loadTopics(topic.id)
  }

  async function handleTopicTitleChange(title: string): Promise<void> {
    if (!detail || title.trim() === '' || title === detail.topic.title) return
    const topic = await api.updateTopic(detail.topic.id, { title })
    setDetail({ ...detail, topic })
    await loadTopics(topic.id)
  }

  async function handleTopicNoteChange(note: string): Promise<void> {
    if (!detail || note === detail.topic.note) return
    const topic = await api.updateTopic(detail.topic.id, { note })
    setDetail({ ...detail, topic })
    await loadTopics(topic.id)
  }

  async function handleDeleteTopic(): Promise<void> {
    if (!detail) return
    const confirmed = window.confirm(`确定删除选题「${detail.topic.title}」吗？\n本地文件不会被删除。`)
    if (!confirmed) return
    await api.deleteTopic(detail.topic.id)
    setDetail(null)
    await loadTopics()
  }

  async function handleImport(importer: (topicId: string) => Promise<TopicAsset[]>): Promise<void> {
    if (!detail) return
    await importer(detail.topic.id)
    await loadDetail(detail.topic.id)
    await loadTopics(detail.topic.id)
  }

  async function handleAssetNoteChange(asset: TopicAsset, note: string): Promise<void> {
    if (!detail || note === asset.note) return
    const updated = await api.updateAsset(asset.id, { note })
    setDetail({
      ...detail,
      assets: detail.assets.map((item) => (item.id === updated.id ? updated : item))
    })
  }

  async function handleDeleteAsset(asset: TopicAsset): Promise<void> {
    if (!detail) return
    const confirmed = window.confirm(`确定删除素材记录「${asset.name}」吗？\n本地文件不会被删除。`)
    if (!confirmed) return
    await api.deleteAsset(asset.id)
    await loadDetail(detail.topic.id)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">李</div>
          <div>
            <h1>LeeDesk</h1>
            <p>自媒体中控台</p>
          </div>
        </div>

        <button className="primary-button" type="button" onClick={() => setCreating(true)}>
          新建选题
        </button>

        {creating && (
          <div className="create-topic-card">
            <label>
              选题标题
              <input
                autoFocus
                value={newTitle}
                placeholder="例如：AI 如何改变个人播客"
                onChange={(event) => setNewTitle(event.target.value)}
              />
            </label>
            <label>
              说明
              <textarea
                value={newNote}
                rows={3}
                placeholder="灵感来源、目标人群、初步思路……"
                onChange={(event) => setNewNote(event.target.value)}
              />
            </label>
            <div className="form-actions">
              <button type="button" onClick={() => setCreating(false)}>取消</button>
              <button className="primary-button" type="button" onClick={() => void handleCreate()}>
                保存
              </button>
            </div>
          </div>
        )}

        <div className="filters">
          <input
            className="search-input"
            value={search}
            placeholder="搜索选题"
            onChange={(event) => setSearch(event.target.value)}
          />
          <div className="status-filter">
            <button
              className={statusFilter === 'all' ? 'active' : ''}
              type="button"
              onClick={() => setStatusFilter('all')}
            >
              全部
            </button>
            {statusOptions.map((option) => (
              <button
                key={option.value}
                className={statusFilter === option.value ? 'active' : ''}
                type="button"
                onClick={() => setStatusFilter(option.value)}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>

        <div className="topic-list">
          {loading && <p className="empty-text">正在加载…</p>}
          {!loading && filteredTopics.length === 0 && <p className="empty-text">暂无选题</p>}
          {filteredTopics.map((topic) => (
            <button
              key={topic.id}
              className={`topic-item ${topic.id === selectedId ? 'selected' : ''}`}
              type="button"
              onClick={() => setSelectedId(topic.id)}
            >
              <strong>{topic.title}</strong>
              <span>{statusOptions.find((option) => option.value === topic.status)?.label}</span>
            </button>
          ))}
        </div>
      </aside>

      <main className="content">
        {!detail && <div className="empty-state">请选择或创建一个选题</div>}

        {detail && (
          <>
            <header className="detail-header">
              <div className="header-main">
                <input
                  className="topic-title-input"
                  value={detail.topic.title}
                  onBlur={(event) => void handleTopicTitleChange(event.target.value)}
                  onChange={(event) => {
                    const title = event.target.value
                    setDetail({ ...detail, topic: { ...detail.topic, title } })
                  }}
                />
                <textarea
                  className="topic-note-input"
                  value={detail.topic.note}
                  rows={2}
                  placeholder="记录选题说明、目标人群或创作思路……"
                  onBlur={(event) => void handleTopicNoteChange(event.target.value)}
                  onChange={(event) => {
                    const note = event.target.value
                    setDetail({ ...detail, topic: { ...detail.topic, note } })
                  }}
                />
              </div>
              <div className="header-actions">
                <select
                  value={detail.topic.status}
                  onChange={(event) => void handleStatusChange(event.target.value as TopicStatus)}
                >
                  {statusOptions.map((option) => (
                    <option key={option.value} value={option.value}>{option.label}</option>
                  ))}
                </select>
                <button type="button" onClick={() => void handleDeleteTopic()}>删除选题</button>
              </div>
            </header>

            <section className="asset-toolbar">
              <h2>素材库 <span>{detail.assets.length}</span></h2>
              <div>
                <button className="primary-button" type="button" onClick={() => void handleImport(api.importFiles)}>
                  导入文件
                </button>
                <button type="button" onClick={() => void handleImport(api.importFolder)}>
                  导入文件夹
                </button>
              </div>
            </section>

            {!detail.assets.length && (
              <div className="empty-assets">
                <p>还没有素材</p>
                <p>导入本地文件或文件夹，开始沉淀这个选题的资料。</p>
              </div>
            )}

            <div className="asset-grid">
              {detail.assets.map((asset) => (
                <article key={asset.id} className="asset-card">
                  {asset.kind === 'image' ? (
                    <div className="asset-preview">
                      <img src={assetUrl(asset.path)} alt={asset.name} />
                    </div>
                  ) : (
                    <div className="asset-preview placeholder">{kindLabels[asset.kind]}</div>
                  )}

                  <div className="asset-body">
                    <h3 title={asset.name}>{asset.name}</h3>
                    <p className="asset-meta">
                      {kindLabels[asset.kind]} · {formatBytes(asset.size)}
                    </p>
                    <p className="asset-path" title={asset.path}>{asset.path}</p>
                    <textarea
                      value={asset.note}
                      rows={2}
                      placeholder="给素材写点备注……"
                      onBlur={(event) => void handleAssetNoteChange(asset, event.target.value)}
                      onChange={(event) => {
                        const note = event.target.value
                        setDetail({
                          ...detail,
                          assets: detail.assets.map((item) =>
                            item.id === asset.id ? { ...item, note } : item
                          )
                        })
                      }}
                    />
                    <div className="asset-actions">
                      <button type="button" onClick={() => void api.revealAsset(asset.path)}>
                        打开位置
                      </button>
                      <button type="button" onClick={() => void handleDeleteAsset(asset)}>
                        删除记录
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  )
}

export default App
