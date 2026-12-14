import { useCallback, useEffect, useState } from 'react'
import type {
  WbClip,
  WbCopy,
  WbMaterialFile,
  WbOutputGroup,
  WbPlatform,
  WbWorkspaceInfo,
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

function clipUrl(filePath: string): string {
  return `asset://local/${encodeURIComponent(filePath)}`
}

interface TaskProgress {
  completed: number
  total: number
  percent: number
}

function taskProgress(task: WorkbenchTask): TaskProgress {
  const requiredSteps: Array<keyof WorkbenchTask['steps']> = task.hasVideo
    ? ['transcribe', 'clips', 'drafts']
    : ['transcribe', 'master', 'clips', 'drafts']
  const completed = requiredSteps.filter((key) => {
    const status = task.steps[key].status
    return status === 'done' || status === 'skipped'
  }).length
  const percent = Math.round((completed / requiredSteps.length) * 100)
  return { completed, total: requiredSteps.length, percent }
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
  const progress = taskProgress(task)
  const [expanded, setExpanded] = useState(false)
  const [transcript, setTranscript] = useState<string | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const [clips, setClips] = useState<WbClip[]>(task.clips)
  const [copy, setCopy] = useState<WbCopy>(task.copy)
  const [clipTab, setClipTab] = useState<'clips' | 'copy'>('clips')
  const masterPath = task.masterPath ?? (task.hasVideo ? task.sourcePath : '')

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
    <article className={expanded ? "wb-task expanded" : "wb-task"}>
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

      <div
        className="wb-task-progress"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.percent}
        aria-valuetext={`${progress.completed}/${progress.total} 步`}
      >
        <div className="wb-progress-track">
          <div
            className={`wb-progress-bar wb-progress-${task.status}`}
            style={{ width: `${progress.percent}%` }}
          />
        </div>
        <span className="wb-progress-value">
          {progress.completed}/{progress.total}
        </span>
      </div>

      {expanded && (
        <div className="wb-task-body">
          <div className="wb-panel-title">
            <div>
              <h3>{task.name}</h3>
              <p>切片 {clips.length} 条 · 文案 {Object.values(copy).every((doc) => doc.title || doc.body) ? '已生成' : '待补全'}</p>
            </div>
            <button
              type="button"
              className="wb-panel-close"
              onClick={(event) => {
                event.stopPropagation()
                setExpanded(false)
              }}
            >
              ×
            </button>
          </div>
          {masterPath && (
            <section className="wb-master-file">
              <div>
                <strong>{task.masterPath ? '成片文件' : '源素材文件'}</strong>
                <code title={masterPath}>{masterPath}</code>
              </div>
              <button
                type="button"
                onClick={() => void api.wbReveal(masterPath)}
              >
                打开文件
              </button>
            </section>
          )}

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
                              <video
                                className="wb-preview"
                                controls
                                preload="metadata"
                                src={clipUrl(c.file ?? '')}
                              />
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

type WorkbenchView = 'tasks' | 'materials' | 'outputs' | 'publish' | 'settings'

const wbNavItems: Array<{ key: WorkbenchView | 'data'; label: string; disabled?: boolean }> = [
  { key: 'tasks', label: '任务' },
  { key: 'materials', label: '素材' },
  { key: 'outputs', label: '产物' },
  { key: 'publish', label: '发布' },
  { key: 'settings', label: '设置' },
  { key: 'data', label: '数据 / 运营（二期）', disabled: true }
]

function formatSize(size: number): string {
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  if (size < 1024 * 1024 * 1024) return `${(size / 1024 / 1024).toFixed(1)} MB`
  return `${(size / 1024 / 1024 / 1024).toFixed(2)} GB`
  }

function formatTime(value: string): string {
  return new Date(value).toLocaleString('zh-CN', { hour12: false })
}

export default function Workbench(): JSX.Element {
  const api = window.leedesk
  const [view, setView] = useState<WorkbenchView>('tasks')
  const [tasks, setTasks] = useState<WorkbenchTask[]>([])
  const [creating, setCreating] = useState(false)
  const [scanning, setScanning] = useState(false)
  const [materials, setMaterials] = useState<WbMaterialFile[]>([])
  const [outputs, setOutputs] = useState<WbOutputGroup[]>([])
  const [workspace, setWorkspace] = useState<WbWorkspaceInfo | null>(null)

  const reloadTasks = useCallback(async () => {
    setTasks(await api.wbList())
  }, [api])

  const reloadMaterials = useCallback(async () => {
    setMaterials(await api.wbListInbox())
  }, [api])

  const reloadOutputs = useCallback(async () => {
    setOutputs(await api.wbListOutputs())
  }, [api])

  const reloadWorkspace = useCallback(async () => {
    setWorkspace(await api.wbWorkspaceInfo())
  }, [api])

  useEffect(() => {
    void reloadTasks()
    return api.wbSubscribe(() => { void reloadTasks() })
  }, [api, reloadTasks])

  useEffect(() => {
    if (view === 'materials') void reloadMaterials()
    if (view === 'outputs') void reloadOutputs()
    if (view === 'settings') void reloadWorkspace()
  }, [api, view, reloadMaterials, reloadOutputs, reloadWorkspace])

  const create = async (): Promise<void> => {
    setCreating(true)
    try {
      await api.wbCreate()
      await Promise.all([reloadTasks(), reloadWorkspace()])
    } finally {
      setCreating(false)
    }
  }

  const scanInbox = async (): Promise<void> => {
    setScanning(true)
    try {
      await api.wbScanInbox()
      await Promise.all([reloadTasks(), reloadMaterials(), reloadWorkspace()])
    } finally {
      setScanning(false)
    }
  }

  return (
    <div className="wb-page">
      <header className="wb-header">
        <div>
          <h1>视频 / 播客自动化工作台</h1>
          <p>桌面主入口 · 素材接入、任务进度、产物确认与发布准备</p>
        </div>
        {view === 'tasks' && (
          <div className="wb-toolbar">
            <button type="button" disabled={creating} onClick={() => void create()}>
              {creating ? '处理中…' : '+ 添加素材'}
            </button>
          </div>
        )}
        {view === 'materials' && (
          <div className="wb-toolbar">
            <button type="button" className="primary-button" disabled={scanning} onClick={() => void scanInbox()}>
              {scanning ? '扫描中…' : '扫描 inbox'}
            </button>
          </div>
        )}
      </header>

      <div className="wb-shell">
        <nav className="wb-nav">
          {wbNavItems.map((item) => (
            <button
              key={item.key}
              type="button"
              className={view === item.key ? 'active' : ''}
              disabled={item.disabled}
              onClick={() => item.key !== 'data' && setView(item.key)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <main className="wb-main">
          {view === 'tasks' && (
            <>
              {tasks.length === 0 && (
                <div className="wb-empty">
                  没有活跃任务。添加素材，或把文件放进 workbench/inbox 后在「素材」页扫描。
                </div>
              )}
              <div className="wb-list">
                {tasks.map((task) => (
                  <TaskCard key={task.id} task={task} api={api} onChanged={() => void reloadTasks()} />
                ))}
              </div>
            </>
          )}

          {view === 'materials' && (
            <section className="wb-panel">
              <div className="wb-section-head">
                <h2>素材接入</h2>
                <span>{materials.length} 个文件</span>
              </div>
              {materials.length === 0 && (
                <div className="wb-empty">inbox 为空。把音视频文件放入 workbench/inbox 后扫描。</div>
              )}
              <ul className="wb-file-list">
                {materials.map((file) => (
                  <li key={file.path}>
                    <div>
                      <strong>{file.name}</strong>
                      <small>
                        {file.recognized ? (file.hasVideo ? '视频' : '音频') : '无法识别'} ·
                        {' '}{formatSize(file.size)} · {formatTime(file.updatedAt)}
                      </small>
                    </div>
                    <div className="wb-file-actions">
                      <button type="button" onClick={() => void api.wbReveal(file.path)}>打开</button>
                      {file.recognized && (
                        <button
                          type="button"
                          className="primary-button"
                          disabled={scanning}
                          onClick={() => void scanInbox()}
                        >
                          建立任务
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {view === 'outputs' && (
            <section className="wb-panel">
              <div className="wb-section-head">
                <h2>产物目录</h2>
                <span>{outputs.length} 个项目</span>
              </div>
              {outputs.length === 0 && (
                <div className="wb-empty">还没有产物。任务完成转写或渲染后会按日期-项目归档。</div>
              )}
              <div className="wb-output-list">
                {outputs.map((group) => (
                  <article key={group.path}>
                    <div className="wb-section-head">
                      <div>
                        <strong>{group.name}</strong>
                        <small>{formatTime(group.updatedAt)}</small>
                      </div>
                      <button type="button" onClick={() => void api.wbReveal(group.path)}>打开目录</button>
                    </div>
                    {group.files.length > 0 && (
                      <ul className="wb-file-list">
                        {group.files.map((file) => (
                          <li key={file.path}>
                            <div>
                              <strong>{file.name}</strong>
                              <small>{file.kind} · {formatSize(file.size)}</small>
                            </div>
                            <button type="button" onClick={() => void api.wbReveal(file.path)}>打开</button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </article>
                ))}
              </div>
            </section>
          )}

          {view === 'publish' && (
            <section className="wb-panel">
              <div className="wb-section-head">
                <h2>发布通道</h2>
                <span>二期</span>
              </div>
              <div className="wb-channel-grid">
                {platformMeta.map((platform) => (
                  <article key={platform.key} className="wb-channel">
                    <h3>{platform.label}</h3>
                    <p>{platform.key === 'fuwuhao' ? '官方 API · 二期接入' : '浏览器 RPA · 二期接入'}</p>
                    <span className="wb-status wb-status-confirmed">未接入</span>
                  </article>
                ))}
              </div>
              <div className="wb-hint">确认闸门保持不变；发布通道接入前不会执行任何发布动作。</div>
            </section>
          )}

          {view === 'settings' && (
            <section className="wb-panel">
              <div className="wb-section-head">
                <h2>设置</h2>
                <span>本地目录与引擎</span>
              </div>
              <div className="wb-setting-grid">
                <label>工作区<code>{workspace?.workspace ?? '…'}</code></label>
                <label>素材入口<code>{workspace?.inbox ?? '…'}</code></label>
                <label>产物目录<code>{workspace?.output ?? '…'}</code></label>
                <label>任务清单<code>{workspace?.tasksFile ?? '…'}</code></label>
              </div>
              <div className="wb-setting-summary">
                <span>运行中 {workspace?.runningCount ?? 0}</span>
                <span>待确认 {workspace?.readyCount ?? 0}</span>
                <span>通知策略：任务完成 / 待确认 / 失败</span>
              </div>
              <div className="wb-hint">渲染引擎可在任务内选择 ffmpeg 无头渲染或剪映草稿。</div>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
