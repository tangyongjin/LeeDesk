import { useCallback, useEffect, useState } from 'react'
import type {
  WbClip,
  WbCopy,
  WbPlatform,
  WorkbenchTask
} from '../../../shared/types'

const stepLabels: Record<string, string> = {
  transcribe: '转写',
  master: '正片',
  clips: '切片',
  drafts: '草稿'
}

const stepStatusLabels: Record<string, string> = {
  pending: '待执行',
  running: '进行中',
  done: '完成',
  failed: '失败',
  skipped: '跳过'
}

const statusLabels: Record<string, string> = {
  running: '处理中',
  ready: '待确认',
  confirmed: '已确认',
  failed: '失败'
}

const platformMeta: Array<{ key: WbPlatform; label: string }> = [
  { key: 'douyin', label: '抖音' },
  { key: 'xiaohongshu', label: '小红书' },
  { key: 'shipinhao', label: '视频号' },
  { key: 'fuwuhao', label: '服务号' }
]

interface TaskEdit {
  clips?: WbClip[]
  copy?: WbCopy
}

function StepBadge({ label, status }: { label: string; status: string }): JSX.Element {
  return (
    <span className={`wb-step wb-step-${status}`}>
      {label}·{stepStatusLabels[status] ?? status}
    </span>
  )
}

function ClipRow(props: {
  clip: WbClip
  onChange: (next: WbClip) => void
  onRemove: () => void
}): JSX.Element {
  const { clip, onChange, onRemove } = props
  return (
    <div className="wb-clip-row">
      <span className="wb-clip-index">{clip.index}</span>
      <input
        className="wb-clip-title"
        value={clip.title}
        placeholder="切片标题"
        onChange={(e) => onChange({ ...clip, title: e.target.value })}
      />
      <input
        className="wb-clip-num"
        type="number"
        value={clip.start}
        step="0.1"
        onChange={(e) => onChange({ ...clip, start: Number(e.target.value) })}
      />
      <span className="wb-clip-dash">→</span>
      <input
        className="wb-clip-num"
        type="number"
        value={clip.end}
        step="0.1"
        onChange={(e) => onChange({ ...clip, end: Number(e.target.value) })}
      />
      <input
        className="wb-clip-reason"
        value={clip.reason ?? ''}
        placeholder="选段理由（可选）"
        onChange={(e) => onChange({ ...clip, reason: e.target.value })}
      />
      <button type="button" className="wb-mini" onClick={onRemove}>删</button>
    </div>
  )
}

function CopyBlock(props: {
  label: string
  doc: { title: string; body: string; tags: string; cover: string }
  onChange: (next: WbCopy['douyin']) => void
}): JSX.Element {
  const { label, doc, onChange } = props
  return (
    <div className="wb-copy-block">
      <h4>{label}</h4>
      <input
        value={doc.title}
        placeholder="标题"
        onChange={(e) => onChange({ ...doc, title: e.target.value })}
      />
      <textarea
        value={doc.body}
        rows={3}
        placeholder="正文"
        onChange={(e) => onChange({ ...doc, body: e.target.value })}
      />
      <input
        value={doc.tags}
        placeholder="话题标签，空格分隔"
        onChange={(e) => onChange({ ...doc, tags: e.target.value })}
      />
      <input
        value={doc.cover}
        placeholder="封面文字"
        onChange={(e) => onChange({ ...doc, cover: e.target.value })}
      />
    </div>
  )
}

function TaskCard(props: {
  task: WorkbenchTask
  api: typeof window.leedesk
  onChanged: () => void
}): JSX.Element {
  const { task, api, onChanged } = props
  const [expanded, setExpanded] = useState(false)
  const [transcript, setTranscript] = useState<string | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const [clips, setClips] = useState<WbClip[]>(task.clips)
  const [copy, setCopy] = useState<WbCopy>(task.copy)
  const [clipTab, setClipTab] = useState<'clips' | 'copy'>('clips')

  useEffect(() => {
    setClips(task.clips)
    setCopy(task.copy)
  }, [task])

  const isReady = task.status === 'ready' || task.status === 'confirmed'

  const toggleTranscript = async (): Promise<void> => {
    if (transcript === null) {
      setTranscript(await api.wbReadTranscript(task.id))
    }
    setShowTranscript(!showTranscript)
  }

  const addClip = (): void => {
    const duration = 60
    const last = clips[clips.length - 1]
    const start = last ? Math.min(last.end, last.end) : 0
    setClips([...clips, {
      index: clips.length + 1,
      title: `切片${clips.length + 1}`,
      start,
      end: start + duration
    }])
  }

  const saveClips = async (): Promise<boolean> => {
    await api.wbSetClips(task.id, clips)
    onChanged()
    return true
  }

  const renderClips = async (): Promise<void> => {
    await saveClips()
    await api.wbRenderClips(task.id)
    onChanged()
  }

  const genDrafts = async (): Promise<void> => {
    await saveClips()
    await api.wbGenDrafts(task.id)
    onChanged()
  }

  const saveCopy = async (): Promise<void> => {
    await api.wbSaveCopy(task.id, copy)
    onChanged()
  }

  const confirm = async (): Promise<void> => {
    await api.wbSaveCopy(task.id, copy)
    await api.wbSetClips(task.id, clips)
    await api.wbConfirm(task.id)
    onChanged()
  }

  return (
    <article className="wb-task">
      <header className="wb-task-head" onClick={() => setExpanded(!expanded)}>
        <div className="wb-task-title">
          <strong>{task.name}</strong>
          <span className={`wb-status wb-status-${task.status}`}>
            {statusLabels[task.status]}
          </span>
        </div>
        <div className="wb-task-steps">
          {Object.entries(task.steps).map(([key, s]) => (
            <StepBadge key={key} label={stepLabels[key]} status={s.status} />
          ))}
        </div>
      </header>

      {expanded && (
        <div className="wb-task-body">
          <div className="wb-toolbar">
            <button type="button" onClick={() => void api.wbReveal(task.dir)}>
              打开产物目录
            </button>
            <button type="button" onClick={() => void toggleTranscript()}>
              {showTranscript ? '隐藏转写稿' : '查看转写稿'}
            </button>
          </div>

          {showTranscript && (
            <pre className="wb-transcript">{transcript ?? '加载中…'}</pre>
          )}

          {isReady && (
            <>
              <div className="wb-tabs">
                <button
                  type="button"
                  className={clipTab === 'clips' ? 'active' : ''}
                  onClick={() => setClipTab('clips')}
                >
                  高光切片（{clips.length}）
                </button>
                <button
                  type="button"
                  className={clipTab === 'copy' ? 'active' : ''}
                  onClick={() => setClipTab('copy')}
                >
                  四平台文案
                </button>
              </div>

              {clipTab === 'clips' && (
                <section className="wb-clips">
                  {clips.map((clip, i) => (
                    <ClipRow
                      key={clip.index}
                      clip={clip}
                      onChange={(next) => {
                        const arr = [...clips]
                        arr[i] = next
                        setClips(arr)
                      }}
                      onRemove={() => setClips(clips.filter((c) => c.index !== clip.index))}
                    />
                  ))}
                  <div className="wb-toolbar">
                    <button type="button" onClick={addClip}>+ 添加切片</button>
                    <button type="button" className="primary-button" onClick={() => void renderClips()}>
                      保存并渲染切片
                    </button>
                    <button type="button" onClick={() => void genDrafts()}>
                      保存并生成剪映草稿
                    </button>
                  </div>
                  {task.clips.some((c) => c.file) && (
                    <ul className="wb-clip-files">
                      {task.clips.filter((c) => c.file).map((c) => (
                        <li key={c.index}>
                          <button type="button" onClick={() => void api.wbReveal(c.file ?? '')}>
                            ▶ {c.title}（{Math.round(c.end - c.start)}s）
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )}

              {clipTab === 'copy' && (
                <section className="wb-copy">
                  <div className="wb-copy-grid">
                    {platformMeta.map((p) => (
                      <CopyBlock
                        key={p.key}
                        label={p.label}
                        doc={copy[p.key]}
                        onChange={(next) => setCopy({ ...copy, [p.key]: next })}
                      />
                    ))}
                  </div>
                  <div className="wb-toolbar">
                    <button type="button" className="primary-button" onClick={() => void saveCopy()}>
                      保存文案
                    </button>
                  </div>
                </section>
              )}

              <div className="wb-confirm">
                <button
                  type="button"
                  className="primary-button"
                  disabled={task.status === 'confirmed'}
                  onClick={() => void confirm()}
                >
                  {task.status === 'confirmed' ? '已确认 ✓' : '确认待发布包'}
                </button>
                <span className="wb-hint">确认后写入 manifest.json，作为发布（二期）的输入</span>
              </div>
            </>
          )}

          {task.status === 'failed' && (
            <div className="wb-error">
              {Object.entries(task.steps)
                .filter(([, s]) => s.status === 'failed')
                .map(([key, s]) => (
                  <p key={key}><strong>{stepLabels[key]}失败：</strong>{s.log}</p>
                ))}
            </div>
          )}
        </div>
      )}
    </article>
  )
}

export default function Workbench(): JSX.Element {
  const api = window.leedesk
  const [tasks, setTasks] = useState<WorkbenchTask[]>([])
  const [creating, setCreating] = useState(false)

  const reload = useCallback(async () => {
    setTasks(await api.wbList())
  }, [api])

  useEffect(() => {
    void reload()
    return api.wbSubscribe(() => { void reload() })
  }, [reload])

  const create = async (): Promise<void> => {
    setCreating(true)
    try {
      await api.wbCreate()
      await reload()
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="wb-page">
      <header className="wb-header">
        <div>
          <h1>视频播客工作台</h1>
          <p>添加素材后自动转写；播客自动出正片；确认前编辑切片与四平台文案</p>
        </div>
        <button
          type="button"
          className="primary-button"
          disabled={creating}
          onClick={() => void create()}
        >
          {creating ? '处理中…' : '+ 添加素材'}
        </button>
      </header>

      {tasks.length === 0 && (
        <div className="wb-empty">
          还没有任务。点击「添加素材」选择音视频文件，或把文件放进 workbench/inbox 后再添加。
        </div>
      )}

      <div className="wb-list">
        {tasks.map((task) => (
          <TaskCard key={task.id} task={task} api={api} onChanged={() => void reload()} />
        ))}
      </div>
    </div>
  )
}
