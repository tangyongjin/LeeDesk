import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { DragEvent as ReactDragEvent } from 'react'
import Workbench from './pages/Workbench'
import type {
  AssetKind,
  ContentKind,
  ContentOutput,
  Inspiration,
  Topic,
  TopicAsset,
  TopicDetail,
  TopicStatus
} from '../../shared/types'

const statusOptions: Array<{ value: TopicStatus; label: string }> = [
  { value: 'idea', label: '灵感' },
  { value: 'collecting', label: '素材收集中' },
  { value: 'ready', label: '准备创作' },
  { value: 'produced', label: '已产出' },
  { value: 'archived', label: '归档' }
]

const kindLabels: Record<AssetKind, string> = {
  image: '图片',
  video: '视频',
  audio: '音频',
  document: '文档',
  link: '链接',
  other: '其他'
}

const assetFilters: Array<{ value: 'all' | AssetKind; label: string }> = [
  { value: 'all', label: '全部' },
  { value: 'image', label: '图片' },
  { value: 'video', label: '视频' },
  { value: 'audio', label: '音频' },
  { value: 'document', label: '文档' },
  { value: 'link', label: '链接' },
  { value: 'other', label: '其他' }
]

const contentKindLabels: Record<ContentKind, string> = {
  short_video: '短视频',
  podcast: '播客'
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

type View = 'ideas' | 'topics' | 'workbench'

function App(): JSX.Element {
  const [view, setView] = useState<View>('workbench')
  const [topics, setTopics] = useState<Topic[]>([])
  const [ideas, setIdeas] = useState<Inspiration[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [detail, setDetail] = useState<TopicDetail | null>(null)
  const [statusFilter, setStatusFilter] = useState<'all' | TopicStatus>('all')
  const [assetFilter, setAssetFilter] = useState<'all' | AssetKind>('all')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [newTitle, setNewTitle] = useState('')
  const [newNote, setNewNote] = useState('')
  const [ideaDraft, setIdeaDraft] = useState('')
  const [linkUrl, setLinkUrl] = useState('')
  const [addingLink, setAddingLink] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [importingDropped, setImportingDropped] = useState(false)
  const [importingClipboard, setImportingClipboard] = useState(false)
  const [missingAssetIds, setMissingAssetIds] = useState<Set<string>>(new Set())
  const [selectedTag, setSelectedTag] = useState<string | null>(null)
  const [tagDrafts, setTagDrafts] = useState<Record<string, string>>({})
  const [loading, setLoading] = useState(true)
  const dragDepth = useRef(0)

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

  const loadIdeas = useCallback(async () => {
    setIdeas(await api.listIdeas())
  }, [api])

  const loadDetail = useCallback(async (topicId: string) => {
    const [nextDetail, missingIds] = await Promise.all([
      api.getTopic(topicId),
      api.getMissingAssetIds(topicId)
    ])
    setDetail(nextDetail)
    setMissingAssetIds(new Set(missingIds))
  }, [api])

  useEffect(() => {
    void Promise.all([loadTopics(), loadIdeas()])
  }, [loadTopics, loadIdeas])

  useEffect(() => {
    if (!selectedId) {
      setDetail(null)
      setMissingAssetIds(new Set())
      return
    }
    void loadDetail(selectedId)
  }, [selectedId, loadDetail])

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent): void => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'w') {
        event.preventDefault()
        setView('workbench')
      }
    }

    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    if (view !== 'topics' || !detail) return

    const handlePaste = (event: ClipboardEvent): void => {
      const hasImage = Array.from(event.clipboardData?.items ?? []).some(
        (item) => item.kind === 'file' && item.type.startsWith('image/')
      )
      if (!hasImage || importingClipboard) return
      event.preventDefault()
      void importClipboardImage()
    }

    window.addEventListener('paste', handlePaste)
    return () => window.removeEventListener('paste', handlePaste)
  }, [api, view, detail, importingClipboard])

  const filteredTopics = useMemo(() => {
    const query = search.trim().toLowerCase()
    return topics.filter((topic) => {
      const statusMatch = statusFilter === 'all' || topic.status === statusFilter
      const searchMatch = query === '' || topic.title.toLowerCase().includes(query)
      return statusMatch && searchMatch
    })
  }, [topics, statusFilter, search])

  const filteredAssets = useMemo(() => {
    if (!detail) return []
    return detail.assets.filter((asset) => {
      const kindMatch = assetFilter === 'all' || asset.kind === assetFilter
      const tagMatch = selectedTag === null || asset.tags.includes(selectedTag)
      return kindMatch && tagMatch
    })
  }, [detail, assetFilter, selectedTag])

  const topicTags = useMemo(() => {
    if (!detail) return []
    const counts = new Map<string, number>()
    for (const asset of detail.assets) {
      for (const tag of asset.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  }, [detail])

  async function refreshMissingAssets(topicId: string): Promise<void> {
    setMissingAssetIds(new Set(await api.getMissingAssetIds(topicId)))
  }

  function topicTitle(topicId: string): string {
    return topics.find((topic) => topic.id === topicId)?.title ?? '未知选题'
  }

  async function handleCreateTopic(): Promise<void> {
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
    await Promise.all([loadTopics(), loadIdeas()])
  }

  async function handleImport(importer: (topicId: string) => Promise<TopicAsset[]>): Promise<void> {
    if (!detail) return
    await importer(detail.topic.id)
    await loadDetail(detail.topic.id)
    await loadTopics(detail.topic.id)
  }

  function handleDragEnter(event: ReactDragEvent<HTMLDivElement>): void {
    if (!detail || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current += 1
    setDragActive(true)
  }

  function handleDragOver(event: ReactDragEvent<HTMLDivElement>): void {
    if (!detail || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    setDragActive(true)
  }

  function handleDragLeave(event: ReactDragEvent<HTMLDivElement>): void {
    if (!detail || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current = Math.max(0, dragDepth.current - 1)
    if (dragDepth.current === 0) setDragActive(false)
  }

  function handleDragDrop(event: ReactDragEvent<HTMLDivElement>): void {
    if (!detail || !event.dataTransfer.types.includes('Files')) return
    event.preventDefault()
    dragDepth.current = 0
    setDragActive(false)

    const paths = Array.from(event.dataTransfer.files)
      .map((file) => api.getPathForFile(file))
      .filter((item) => item.trim() !== '')
    if (paths.length > 0) void importDroppedPaths(paths)
  }

  async function importDroppedPaths(paths: string[]): Promise<void> {
    if (!detail) return
    setImportingDropped(true)
    try {
      await api.importDroppedPaths(detail.topic.id, paths)
      await loadDetail(detail.topic.id)
      await loadTopics(detail.topic.id)
    } catch (error) {
      window.alert(`导入拖拽素材失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setImportingDropped(false)
    }
  }

  async function importClipboardImage(): Promise<void> {
    if (!detail) return
    setImportingClipboard(true)
    try {
      await api.importClipboardImage(detail.topic.id)
      await loadDetail(detail.topic.id)
      await loadTopics(detail.topic.id)
    } catch (error) {
      window.alert(`导入剪贴板截图失败：${error instanceof Error ? error.message : String(error)}`)
    } finally {
      setImportingClipboard(false)
    }
  }

  async function handleAddLink(): Promise<void> {
    if (!detail || linkUrl.trim() === '') return
    setAddingLink(true)
    try {
      await api.addLink(detail.topic.id, linkUrl)
      setLinkUrl('')
      await loadDetail(detail.topic.id)
      await loadTopics(detail.topic.id)
    } finally {
      setAddingLink(false)
    }
  }

  function patchDetailAsset(asset: TopicAsset): void {
    if (!detail) return
    setDetail({
      ...detail,
      assets: detail.assets.map((item) => (item.id === asset.id ? asset : item))
    })
  }

  function linkNeedsMetadata(asset: TopicAsset): boolean {
    return (
      asset.kind === 'link' &&
      asset.metadataStatus !== 'manual' &&
      (asset.metadataStatus === 'incomplete' || !asset.summary?.trim())
    )
  }

  async function handleAssetNoteChange(asset: TopicAsset, note: string): Promise<void> {
    if (!detail || note === asset.note) return
    const updated = await api.updateAsset(asset.id, { note })
    patchDetailAsset(updated)
  }

  async function handleLinkTitleChange(asset: TopicAsset, title: string): Promise<void> {
    if (!detail || title.trim() === '' || title === asset.name) return
    try {
      const updated = await api.updateAsset(asset.id, { title })
      patchDetailAsset(updated)
    } catch (error) {
      window.alert(`保存链接标题失败：${error instanceof Error ? error.message : String(error)}`)
      await loadDetail(asset.topicId)
    }
  }

  async function handleLinkSummaryChange(asset: TopicAsset, summary: string): Promise<void> {
    if (!detail || summary === (asset.summary ?? '')) return
    try {
      const updated = await api.updateAsset(asset.id, { summary })
      patchDetailAsset(updated)
    } catch (error) {
      window.alert(`保存链接简介失败：${error instanceof Error ? error.message : String(error)}`)
      await loadDetail(asset.topicId)
    }
  }

  async function handleRepairAsset(asset: TopicAsset): Promise<void> {
    if (!detail) return
    try {
      const updated = await api.repairAsset(asset.id)
      if (!updated) return
      patchDetailAsset(updated)
      const missingIds = await api.getMissingAssetIds(detail.topic.id)
      setMissingAssetIds(new Set(missingIds))
    } catch (error) {
      window.alert(`修复素材失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  async function handleAssetTagsChange(asset: TopicAsset, tags: string[]): Promise<void> {
    try {
      const updated = await api.updateAsset(asset.id, { tags })
      patchDetailAsset(updated)
    } catch (error) {
      window.alert(`保存标签失败：${error instanceof Error ? error.message : String(error)}`)
      await loadDetail(asset.topicId)
    }
  }

  function handleAddAssetTag(asset: TopicAsset): Promise<void> {
    const rawTag = tagDrafts[asset.id]?.trim() ?? ''
    if (!rawTag) return Promise.resolve()
    const tag = rawTag.slice(0, 24)
    setTagDrafts((current) => ({ ...current, [asset.id]: '' }))
    if (asset.tags.includes(tag)) return Promise.resolve()
    return handleAssetTagsChange(asset, [...asset.tags, tag].slice(0, 12))
  }

  function handleRemoveAssetTag(asset: TopicAsset, tag: string): Promise<void> {
    return handleAssetTagsChange(
      asset,
      asset.tags.filter((item) => item !== tag)
    )
  }

  async function handleDeleteAsset(asset: TopicAsset): Promise<void> {
    if (!detail) return
    const confirmed = window.confirm(`确定删除素材记录「${asset.name}」吗？\n本地文件不会被删除。`)
    if (!confirmed) return
    await api.deleteAsset(asset.id)
    await loadDetail(detail.topic.id)
  }

  async function handleCreateIdea(): Promise<void> {
    if (ideaDraft.trim() === '') return
    await api.createIdea({ text: ideaDraft })
    setIdeaDraft('')
    await Promise.all([loadIdeas(), selectedId ? loadDetail(selectedId) : Promise.resolve()])
  }

  async function handleIdeaChange(idea: Inspiration, text: string): Promise<void> {
    if (text.trim() === '' || text === idea.text) return
    const updated = await api.updateIdea(idea.id, { text })
    setIdeas((current) => current.map((item) => (item.id === updated.id ? updated : item)))
    if (selectedId) void loadDetail(selectedId)
  }

  async function handleDeleteIdea(idea: Inspiration): Promise<void> {
    const confirmed = window.confirm('确定删除这条灵感吗？')
    if (!confirmed) return
    await api.deleteIdea(idea.id)
    await Promise.all([loadIdeas(), selectedId ? loadDetail(selectedId) : Promise.resolve()])
  }

  async function handleLinkIdea(ideaId: string, topicId: string): Promise<void> {
    if (!topicId) return
    await api.linkIdea(ideaId, topicId)
    await Promise.all([loadIdeas(), selectedId ? loadDetail(selectedId) : Promise.resolve()])
  }

  async function handleUnlinkIdea(ideaId: string, topicId: string): Promise<void> {
    await api.unlinkIdea(ideaId, topicId)
    await Promise.all([loadIdeas(), selectedId ? loadDetail(selectedId) : Promise.resolve()])
  }

  async function handleCreateOutput(kind: ContentKind): Promise<void> {
    if (!detail) return
    await api.createOutput(detail.topic.id, kind)
    await loadDetail(detail.topic.id)
    await loadTopics(detail.topic.id)
  }

  function patchDetailOutput(updated: ContentOutput): void {
    if (!detail) return
    setDetail({
      ...detail,
      outputs: detail.outputs.map((item) => (item.id === updated.id ? updated : item))
    })
  }

  async function handleOutputBlur(output: ContentOutput, field: keyof ContentOutput, value: string): Promise<void> {
    if (!detail || output[field] === value) return
    const updated = await api.updateOutput(output.id, { [field]: value })
    patchDetailOutput(updated)
  }

  async function handleDeleteOutput(output: ContentOutput): Promise<void> {
    if (!detail) return
    const confirmed = window.confirm(`确定删除「${output.title}」吗？`)
    if (!confirmed) return
    await api.deleteOutput(output.id)
    await loadDetail(detail.topic.id)
  }

  async function handleLinkOutputAsset(output: ContentOutput, assetId: string): Promise<void> {
    if (!assetId) return
    try {
      const updated = await api.linkOutputAsset(output.id, assetId)
      patchDetailOutput(updated)
    } catch (error) {
      window.alert(`关联素材失败：${error instanceof Error ? error.message : String(error)}`)
      await loadDetail(output.topicId)
    }
  }

  async function handleUnlinkOutputAsset(output: ContentOutput, assetId: string): Promise<void> {
    const updated = await api.unlinkOutputAsset(output.id, assetId)
    patchDetailOutput(updated)
  }

  return (
    <div
      className={`app-shell${dragActive && view === 'topics' && detail ? ' drag-active' : ''}`}
      onDragEnter={view === 'topics' && detail ? handleDragEnter : undefined}
      onDragOver={view === 'topics' && detail ? handleDragOver : undefined}
      onDragLeave={view === 'topics' && detail ? handleDragLeave : undefined}
      onDrop={(event) => {
        if (view === 'topics' && detail) handleDragDrop(event)
      }}
    >
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">李</div>
          <div>
            <h1>LeeDesk</h1>
            <p>自媒体中控台</p>
          </div>
        </div>

        {(view === 'topics' && detail && (dragActive || importingDropped || importingClipboard)) && (
          <div className="drag-import-overlay">
            {importingClipboard ? '正在导入截图…' : importingDropped ? '正在导入素材…' : '松开以导入文件 / 文件夹'}
          </div>
        )}

        <nav className="main-nav">
          <button
            className={view === 'ideas' ? 'active' : ''}
            type="button"
            onClick={() => setView('ideas')}
          >
            灵感池
          </button>
          <button
            className={view === 'topics' ? 'active' : ''}
            type="button"
            onClick={() => setView('topics')}
          >
            选题工作台
          </button>
          <button
            className={view === 'workbench' ? 'active' : ''}
            type="button"
            onClick={() => setView('workbench')}
          >
            视频工作台
          </button>
        </nav>

        {view === 'topics' && (
          <>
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
                  <button className="primary-button" type="button" onClick={() => void handleCreateTopic()}>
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
              <div className="filter-group">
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
          </>
        )}

        {view === 'ideas' && (
          <div className="sidebar-note">
            灵感先集中记录，之后再归类到一个或多个选题。
          </div>
        )}
      </aside>

      <main className="content">
        {view === 'ideas' && (
          <>
            <section className="page-header">
              <div>
                <h1>灵感池</h1>
                <p>先记录，不着急判断能不能做成内容。</p>
              </div>
            </section>

            <section className="idea-editor">
              <textarea
                value={ideaDraft}
                rows={4}
                placeholder="想到什么就写什么：一句话、一个观点、一个案例、一个反常识……"
                onChange={(event) => setIdeaDraft(event.target.value)}
              />
              <div className="form-actions">
                <button className="primary-button" type="button" onClick={() => void handleCreateIdea()}>
                  保存灵感
                </button>
              </div>
            </section>

            {!ideas.length && (
              <div className="empty-state">
                还没有灵感
                <p>先从一句话开始，不需要完整选题。</p>
              </div>
            )}

            <div className="idea-grid">
              {ideas.map((idea) => (
                <article key={idea.id} className="idea-card">
                  <textarea
                    value={idea.text}
                    rows={4}
                    onBlur={(event) => void handleIdeaChange(idea, event.target.value)}
                    onChange={(event) => {
                      const text = event.target.value
                      setIdeas((current) => current.map((item) =>
                        item.id === idea.id ? { ...item, text } : item
                      ))
                    }}
                  />

                  <div className="linked-topics">
                    {idea.topicIds.map((topicId) => (
                      <span key={topicId} className="topic-chip">
                        {topicTitle(topicId)}
                        <button
                          type="button"
                          onClick={() => void handleUnlinkIdea(idea.id, topicId)}
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>

                  <select
                    value=""
                    onChange={(event) => void handleLinkIdea(idea.id, event.target.value)}
                  >
                    <option value="">归类到选题…</option>
                    {topics.map((topic) => (
                      <option key={topic.id} value={topic.id}>{topic.title}</option>
                    ))}
                  </select>

                  <div className="idea-actions">
                    <span>可归到多个选题</span>
                    <button type="button" onClick={() => void handleDeleteIdea(idea)}>
                      删除
                    </button>
                  </div>
                </article>
              ))}
            </div>
          </>
        )}

        {view === 'topics' && !detail && (
          <div className="empty-state">请选择或创建一个选题</div>
        )}

        {view === 'topics' && detail && (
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
              <div className="toolbar-actions">
                <button type="button" onClick={() => void refreshMissingAssets(detail.topic.id)}>
                  刷新检查
                </button>
                <button className="primary-button" type="button" onClick={() => void handleImport(api.importFiles)}>
                  导入文件
                </button>
                <button type="button" onClick={() => void handleImport(api.importFolder)}>
                  导入文件夹
                </button>
                <button
                  type="button"
                  disabled={importingClipboard}
                  onClick={() => void importClipboardImage()}
                >
                  {importingClipboard ? '导入中…' : '粘贴截图'}
                </button>
              </div>
            </section>

            <div className="link-adder">
              <input
                value={linkUrl}
                placeholder="粘贴网页链接，例如文章、播客页面或视频页面"
                onChange={(event) => setLinkUrl(event.target.value)}
              />
              <button
                className="primary-button"
                type="button"
                disabled={addingLink}
                onClick={() => void handleAddLink()}
              >
                {addingLink ? '读取中…' : '添加链接'}
              </button>
            </div>

            <div className="filter-group asset-filter">
              {assetFilters.map((filter) => (
                <button
                  key={filter.value}
                  className={assetFilter === filter.value ? 'active' : ''}
                  type="button"
                  onClick={() => setAssetFilter(filter.value)}
                >
                  {filter.label}
                </button>
              ))}
            </div>

            {topicTags.length > 0 && (
              <div className="filter-group tag-filter">
                <button
                  className={selectedTag === null ? 'active' : ''}
                  type="button"
                  onClick={() => setSelectedTag(null)}
                >
                  全部标签
                </button>
                {topicTags.map(([tag, count]) => (
                  <button
                    key={tag}
                    className={selectedTag === tag ? 'active' : ''}
                    type="button"
                    onClick={() => setSelectedTag((current) => (current === tag ? null : tag))}
                  >
                    {tag}
                    <span>{count}</span>
                  </button>
                ))}
              </div>
            )}

            {!filteredAssets.length && (
              <div className="empty-assets">
                <p>暂无素材</p>
                <p>可以导入本地文件、文件夹、粘贴截图，或粘贴网页链接。</p>
              </div>
            )}

            <div className="asset-grid">
              {filteredAssets.map((asset) => (
                <article key={asset.id} className="asset-card">
                  {asset.kind === 'image' && missingAssetIds.has(asset.id) ? (
                    <div className="asset-preview placeholder missing">⚠️ 文件缺失</div>
                  ) : asset.kind === 'image' ? (
                    <div className="asset-preview">
                      <img src={assetUrl(asset.path)} alt={asset.name} />
                    </div>
                  ) : (
                    <div className="asset-preview placeholder">
                      {asset.kind === 'link' ? '🔗' : kindLabels[asset.kind]}
                    </div>
                  )}

                  <div className="asset-body">
                    {linkNeedsMetadata(asset) && (
                      <p className="link-warning">链接信息抓取失败或不完整，请手动补全标题 / 简介。</p>
                    )}

                    {asset.kind !== 'link' && missingAssetIds.has(asset.id) && (
                      <p className="asset-warning">本地文件缺失，可选择已移动或重命名后的文件修复记录。</p>
                    )}

                    {asset.kind === 'link' ? (
                      <>
                        <input
                          className="link-title-input"
                          value={asset.name}
                          title={asset.name}
                          onBlur={(event) => void handleLinkTitleChange(asset, event.target.value)}
                          onChange={(event) => {
                            const nextAsset = { ...asset, name: event.target.value }
                            setDetail({
                              ...detail,
                              assets: detail.assets.map((item) =>
                                item.id === asset.id ? nextAsset : item
                              )
                            })
                          }}
                        />
                        <textarea
                          className="link-summary-input"
                          value={asset.summary ?? ''}
                          rows={3}
                          placeholder="网页简介；抓取失败时可以手动补全……"
                          onBlur={(event) => void handleLinkSummaryChange(asset, event.target.value)}
                          onChange={(event) => {
                            const nextAsset = { ...asset, summary: event.target.value }
                            setDetail({
                              ...detail,
                              assets: detail.assets.map((item) =>
                                item.id === asset.id ? nextAsset : item
                              )
                            })
                          }}
                        />
                        <button
                          className="link-button"
                          type="button"
                          onClick={() => void api.openLink(asset.url ?? '')}
                        >
                          打开网页
                        </button>
                      </>
                    ) : (
                      <>
                        <h3 title={asset.name}>{asset.name}</h3>
                        <p className="asset-meta">
                          {kindLabels[asset.kind]} · {formatBytes(asset.size)}
                        </p>
                        <p className="asset-path" title={asset.path}>{asset.path}</p>
                      </>
                    )}

                    <div className="asset-tags">
                      {asset.tags.map((tag) => (
                        <span
                          key={tag}
                          className={`asset-label-chip${selectedTag === tag ? ' active' : ''}`}
                        >
                          <button
                            type="button"
                            title={selectedTag === tag ? '取消标签筛选' : '按标签筛选'}
                            onClick={() => setSelectedTag((current) => (current === tag ? null : tag))}
                          >
                            {tag}
                          </button>
                          <button
                            type="button"
                            title="从素材移除标签"
                            onClick={() => void handleRemoveAssetTag(asset, tag)}
                          >
                            ×
                          </button>
                        </span>
                      ))}
                    </div>

                    <div className="tag-editor">
                      <input
                        list={`asset-tags-${asset.id}`}
                        value={tagDrafts[asset.id] ?? ''}
                        placeholder="添加标签，如：竞品 / 播客灵感"
                        onChange={(event) => {
                          const value = event.target.value
                          setTagDrafts((current) => ({ ...current, [asset.id]: value }))
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault()
                            void handleAddAssetTag(asset)
                          }
                        }}
                      />
                      <datalist id={`asset-tags-${asset.id}`}>
                        {topicTags.map(([tag]) => (
                          <option key={tag} value={tag} />
                        ))}
                      </datalist>
                      <button
                        type="button"
                        disabled={(tagDrafts[asset.id] ?? '').trim() === ''}
                        onClick={() => void handleAddAssetTag(asset)}
                      >
                        添加
                      </button>
                    </div>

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
                      {asset.kind === 'link' ? (
                        <span className="asset-tag">链接素材</span>
                      ) : (
                        <div className="local-asset-actions">
                          {missingAssetIds.has(asset.id) && (
                            <button type="button" onClick={() => void handleRepairAsset(asset)}>
                              选择文件修复
                            </button>
                          )}
                          <button type="button" onClick={() => void api.revealAsset(asset.path)}>
                            打开位置
                          </button>
                        </div>
                      )}
                      <button type="button" onClick={() => void handleDeleteAsset(asset)}>
                        删除记录
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>

            {detail.ideas.length > 0 && (
              <section className="workspace-section">
                <h2>关联灵感 <span>{detail.ideas.length}</span></h2>
                <div className="mini-idea-grid">
                  {detail.ideas.map((idea) => (
                    <article key={idea.id} className="mini-idea">
                      <p>{idea.text}</p>
                      <button
                        type="button"
                        onClick={() => void handleUnlinkIdea(idea.id, detail.topic.id)}
                      >
                        移出选题
                      </button>
                    </article>
                  ))}
                </div>
              </section>
            )}

            <section className="workspace-section">
              <div className="section-header">
                <h2>内容产出 <span>{detail.outputs.length}</span></h2>
                <div>
                  <button
                    className="primary-button"
                    type="button"
                    onClick={() => void handleCreateOutput('short_video')}
                  >
                    新建短视频
                  </button>
                  <button type="button" onClick={() => void handleCreateOutput('podcast')}>
                    新建播客
                  </button>
                </div>
              </div>

              {!detail.outputs.length && (
                <div className="empty-assets">
                  <p>还没有内容产出</p>
                  <p>一个选题可以拆成多条短视频或多期播客。</p>
                </div>
              )}

              <div className="output-grid">
                {detail.outputs.map((output) => (
                  <article key={output.id} className="output-card">
                    <div className="output-header">
                      <span className="output-kind">{contentKindLabels[output.kind]}</span>
                      <button type="button" onClick={() => void handleDeleteOutput(output)}>
                        删除
                      </button>
                    </div>

                    <input
                      className="output-title"
                      value={output.title}
                      onBlur={(event) => void handleOutputBlur(output, 'title', event.target.value)}
                      onChange={(event) => patchDetailOutput({ ...output, title: event.target.value })}
                    />

                    {output.kind === 'short_video' && (
                      <>
                        <label>
                          脚本
                          <textarea
                            value={output.script}
                            rows={5}
                            onBlur={(event) => void handleOutputBlur(output, 'script', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, script: event.target.value })}
                          />
                        </label>
                        <label>
                          分镜 / 拍摄提醒
                          <textarea
                            value={output.storyboard}
                            rows={3}
                            onBlur={(event) => void handleOutputBlur(output, 'storyboard', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, storyboard: event.target.value })}
                          />
                        </label>
                        <label>
                          封面思路
                          <textarea
                            value={output.coverNote}
                            rows={2}
                            onBlur={(event) => void handleOutputBlur(output, 'coverNote', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, coverNote: event.target.value })}
                          />
                        </label>
                      </>
                    )}

                    {output.kind === 'podcast' && (
                      <>
                        <label>
                          大纲
                          <textarea
                            value={output.outline}
                            rows={5}
                            onBlur={(event) => void handleOutputBlur(output, 'outline', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, outline: event.target.value })}
                          />
                        </label>
                        <label>
                          讨论要点
                          <textarea
                            value={output.talkingPoints}
                            rows={3}
                            onBlur={(event) => void handleOutputBlur(output, 'talkingPoints', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, talkingPoints: event.target.value })}
                          />
                        </label>
                        <label>
                          Shownotes
                          <textarea
                            value={output.showNotes}
                            rows={3}
                            onBlur={(event) => void handleOutputBlur(output, 'showNotes', event.target.value)}
                            onChange={(event) => patchDetailOutput({ ...output, showNotes: event.target.value })}
                          />
                        </label>
                      </>
                    )}

                    <section className="output-links">
                      <label>关联素材</label>
                      {output.assetIds.length === 0 && <p>尚未关联素材。</p>}
                      {output.assetIds.length > 0 && (
                        <div className="asset-chips">
                          {output.assetIds.map((assetId) => {
                            const asset = detail.assets.find((item) => item.id === assetId)
                            if (!asset) return null
                            return (
                              <span key={assetId} className="asset-chip">
                                {asset.name}
                                <button
                                  type="button"
                                  onClick={() => void handleUnlinkOutputAsset(output, assetId)}
                                >
                                  ×
                                </button>
                              </span>
                            )
                          })}
                        </div>
                      )}
                      <select
                        value=""
                        disabled={detail.assets.length === 0}
                        onChange={(event) => void handleLinkOutputAsset(output, event.target.value)}
                      >
                        <option value="">关联素材…</option>
                        {detail.assets
                          .filter((asset) => !output.assetIds.includes(asset.id))
                          .map((asset) => (
                            <option key={asset.id} value={asset.id}>{asset.name}</option>
                          ))}
                      </select>
                    </section>
                  </article>
                ))}
              </div>
            </section>
          </>
        )}

        {view === 'workbench' && <Workbench />}
      </main>
    </div>
  )
}

export default App
