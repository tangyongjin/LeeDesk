import { useCallback, useEffect, useState } from 'react'
import type {
  AnalyticsComment,
  AnalyticsMetrics,
  AnalyticsRecord,
  AnalyticsOverview,
  AppNotification,
  AppSettingsInfo,
  CommentRpaCheckResult,
  EnvironmentReadiness,
  ServiceAccountConnectivity,
  GenerationAsset,
  GenerationAssetKind,
  GenerationMode,
  GenerationRun,
  GenerationRunInput,
  DigitalHumanProviderStatus,
  GenerationWorkspaceInfo,
  PublishChannelInfo,
  PublishPackage,
  PublishStatus,
  WbClip,
  WbCopy,
  WbMaterialFile,
  WbOutputGroup,
  WbPlatform,
  WbWorkspaceInfo,
  WorkbenchTask
} from '../../../shared/types'
import { taskFailureReasons } from '../../../shared/failure'
import { platformCopyIssues, selectedPlatformCopyIssues, wbPlatformLabels } from '../../../shared/workbench-copy'
import {
  filterAnalyticsAccounts,
  filterAnalyticsComments,
  filterAnalyticsRecords,
  type AnalyticsPlatformFilter
} from '../../../shared/analytics-view'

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

const digitalHumanStatusLabels: Record<DigitalHumanProviderStatus, string> = {
  unconfigured: '未接入',
  ready: '已接入',
  invalid: '配置错误'
}

const statusLabels: Record<string, string> = {
  running: '处理中',
  ready: '待确认',
  confirmed: '已确认',
  failed: '失败'
}

const platformMeta = (Object.keys(wbPlatformLabels) as Array<keyof typeof wbPlatformLabels>)
  .map((key) => ({ key, label: wbPlatformLabels[key] }))

interface TaskEdit {
  clips?: WbClip[]
  copy?: WbCopy
}

function mediaFileName(filePath: string): string {
  return filePath.split(/[\\/]/).pop() ?? filePath
}

function clipUrl(filePath: string): string {
  return `asset://local/${encodeURIComponent(filePath)}`
}

const AUDIO_MEDIA_EXTENSIONS = new Set([
  'mp3', 'wav', 'm4a', 'flac', 'aac', 'ogg', 'opus'
])

function isAudioMediaPath(filePath: string): boolean {
  const extension = filePath.split('.').pop()?.toLowerCase() ?? ''
  return AUDIO_MEDIA_EXTENSIONS.has(extension)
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

function formatCopyForClipboard(doc: WbCopy[WbPlatform]): string {
  return [
    doc.title,
    doc.body,
    doc.tags ? `话题标签：${doc.tags}` : '',
    doc.cover ? `封面文字：${doc.cover}` : ''
  ].filter(Boolean).join('\n\n')
}

function PublishCopyBlock(props: {
  label: string
  doc: WbCopy[WbPlatform]
}): JSX.Element {
  const { label, doc } = props
  const [copied, setCopied] = useState(false)

  const copy = async (): Promise<void> => {
    await navigator.clipboard.writeText(formatCopyForClipboard(doc))
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div className="wb-package-copy">
      <div className="wb-section-head">
        <h4>{label}</h4>
        <button
          type="button"
          disabled={!formatCopyForClipboard(doc)}
          onClick={() => void copy()}
        >
          {copied ? '已复制' : '复制'}
        </button>
      </div>
      {doc.title && <strong className="wb-package-copy-title">{doc.title}</strong>}
      {doc.body && <p className="wb-package-copy-body">{doc.body}</p>}
      {doc.tags && <small>话题：{doc.tags}</small>}
      {doc.cover && <small>封面：{doc.cover}</small>}
      {!doc.title && !doc.body && !doc.tags && !doc.cover && (
        <small>暂无文案</small>
      )}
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
  highlighted: boolean
  onChanged: () => void
  onConfirmed: () => Promise<void>
}): JSX.Element {
  const { task, api, highlighted, onChanged, onConfirmed } = props
  const progress = taskProgress(task)
  const [expanded, setExpanded] = useState(false)
  const [transcript, setTranscript] = useState<string | null>(null)
  const [showTranscript, setShowTranscript] = useState(false)
  const [clips, setClips] = useState<WbClip[]>(task.clips)
  const [copy, setCopy] = useState<WbCopy>(task.copy)
  const [clipTab, setClipTab] = useState<'clips' | 'copy' | 'generation'>('clips')
  const [generationInfo, setGenerationInfo] = useState<GenerationWorkspaceInfo | null>(null)
  const [generationAssets, setGenerationAssets] = useState<GenerationAsset[]>([])
  const [generationRuns, setGenerationRuns] = useState<GenerationRun[]>([])
  const [assetKind, setAssetKind] = useState<GenerationAssetKind>('broll')
  const [assetName, setAssetName] = useState('')
  const [assetSource, setAssetSource] = useState('')
  const [assetLicense, setAssetLicense] = useState('')
  const [assetTags, setAssetTags] = useState('')
  const [assetAuthorized, setAssetAuthorized] = useState(false)
  const [mode, setMode] = useState<GenerationMode>('broll')
  const [selectedAssetId, setSelectedAssetId] = useState('')
  const [textPrompt, setTextPrompt] = useState('')
  const [generationBusy, setGenerationBusy] = useState(false)
  const [generationError, setGenerationError] = useState<string | null>(null)
  const [autoPersona, setAutoPersona] = useState(true)
  const [confirming, setConfirming] = useState(false)
  const masterPath = task.masterPath ?? (task.hasVideo ? task.sourcePath : '')
  const [generationSource, setGenerationSource] = useState(masterPath)

  useEffect(() => {
    setClips(task.clips)
    setCopy(task.copy)
  }, [task])

  useEffect(() => {
    if (highlighted) setExpanded(true)
  }, [highlighted])

  const isReady = task.status === 'ready' || task.status === 'confirmed'
  const copyIssues = platformCopyIssues(copy)

  const toggleTranscript = async (): Promise<void> => {
    if (transcript === null) {
      setTranscript(await api.wbReadTranscript(task.id))
    }
    setShowTranscript(!showTranscript)
  }

  const reloadGeneration = async (): Promise<void> => {
    setGenerationInfo(await api.wbGenerationInfo())
    setGenerationAssets(await api.wbListGenerationAssets())
    setGenerationRuns(await api.wbListGenerationRuns())
  }

  useEffect(() => {
    if (clipTab === 'generation') void reloadGeneration()
  }, [clipTab])

  const selectedSourceClip = clips.find((clip) => clip.file && clip.file === generationSource)
  const personaQuery = [
    selectedSourceClip?.reason,
    task.name,
    selectedSourceClip?.title,
    copy.douyin.tags,
    copy.xiaohongshu.tags
  ].filter(Boolean).join(' ')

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
    setConfirming(true)
    try {
      await api.wbSaveCopy(task.id, copy)
      await api.wbSetClips(task.id, clips)
      await api.wbConfirm(task.id)
      await onConfirmed()
      onChanged()
    } finally {
      setConfirming(false)
    }
  }

  return (
    <article
      id={`task-${task.id}`}
      className={[
        'wb-task',
        expanded ? 'expanded' : '',
        highlighted ? 'wb-notification-highlight' : ''
      ].filter(Boolean).join(' ')}
    >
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

      {!expanded && task.status === 'failed' && (
        <div className="wb-error wb-failure-summary">
          {taskFailureReasons(task).map(({ step, reason }) => (
            <p key={step}><strong>{stepLabels[step]}失败：</strong>{reason}</p>
          ))}
          <button type="button" onClick={() => void api.wbRetryTask(task.id).then(onChanged)}>
            重试失败步骤
          </button>
        </div>
      )}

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
                <button
                  type="button"
                  className={clipTab === 'generation' ? 'active' : ''}
                  onClick={() => setClipTab('generation')}
                >
                  生成增强
                </button>
              </div>

              {clipTab === 'generation' && (
                <section className="wb-generation">
                  <div className="wb-generation-grid">
                    <form
                      className="wb-generate-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (generationBusy) return
                        setGenerationBusy(true)
                        setGenerationError(null)
                        void api.wbImportGenerationAsset({
                          kind: assetKind,
                          name: assetName,
                          source: assetSource,
                          license: assetLicense,
                          tags: assetTags.split(/[,，#\s]+/).filter(Boolean),
                          authorized: assetAuthorized
                        }).then((result: GenerationAsset | null) => {
                          if (result) {
                            setAssetName('')
                            setAssetSource('')
                            setAssetLicense('')
                            setAssetTags('')
                            setAssetAuthorized(false)
                            return reloadGeneration()
                          }
                          return undefined
                        }).catch((error: unknown) => {
                          setGenerationError(error instanceof Error ? error.message : String(error))
                        }).finally(() => setGenerationBusy(false))
                      }}
                    >
                      <h4>登记授权素材</h4>
                      <select value={assetKind} onChange={(e) => setAssetKind(e.target.value as GenerationAssetKind)}>
                        <option value="digital_human">数字人形象</option>
                        <option value="broll">AI / 本地 B-roll</option>
                        <option value="presenter">真人出镜素材</option>
                      </select>
                      <input value={assetName} onChange={(e) => setAssetName(e.target.value)} placeholder="素材名称" required />
                      <input value={assetSource} onChange={(e) => setAssetSource(e.target.value)} placeholder="来源（如自摄 / 已购版权 / 自有形象）" required />
                      <input value={assetLicense} onChange={(e) => setAssetLicense(e.target.value)} placeholder="授权 / 许可说明" required />
                      <input value={assetTags} onChange={(e) => setAssetTags(e.target.value)} placeholder="匹配标签，逗号分隔" />
                      {assetKind === 'presenter' && (
                        <label className="wb-consent">
                          <input type="checkbox" checked={assetAuthorized} onChange={(e) => setAssetAuthorized(e.target.checked)} required />
                          我已取得该真人形象的肖像授权
                        </label>
                      )}
                      <button type="submit" disabled={generationBusy}>选择文件并登记</button>
                    </form>

                    <form
                      className="wb-generate-form"
                      onSubmit={(event) => {
                        event.preventDefault()
                        if (!generationSource) return
                        if (generationBusy) return
                        if (!autoPersona && !selectedAssetId) return
                        setGenerationBusy(true)
                        setGenerationError(null)
                        const input: GenerationRunInput = {
                          taskId: task.id,
                          taskName: task.name,
                          taskDir: task.dir,
                          sourcePath: generationSource,
                          mode,
                          assetIds: autoPersona && mode === 'digital_human' ? [] : [selectedAssetId],
                          autoPersona: autoPersona && mode === 'digital_human',
                          personaQuery,
                          textPrompt
                        }
                        void api.wbCreateGenerationRun(input).then(() => reloadGeneration()).catch((error: unknown) => {
                          setGenerationError(error instanceof Error ? error.message : String(error))
                        }).finally(() => setGenerationBusy(false))
                      }}
                    >
                      <h4>发起生成增强</h4>
                      {generationInfo && (
                        <div>
                          <small>
                            外部数字人模型：{digitalHumanStatusLabels[generationInfo.digitalHuman.status]}
                            {generationInfo.digitalHuman.message ? ` · ${generationInfo.digitalHuman.message}` : ''}
                          </small>
                        </div>
                      )}
                      <select value={mode} onChange={(e) => setMode(e.target.value as GenerationMode)}>
                        <option value="digital_human">数字人播报</option>
                        <option value="broll">B-roll 画面补充</option>
                        <option value="presenter">真人出镜合成</option>
                      </select>
                      <select value={generationSource ?? ''} onChange={(e) => setGenerationSource(e.target.value)}>
                        <option value="">选择源片 / 音频</option>
                        {clips.filter((clip) => clip.file).map((clip) => (
                          <option key={clip.index} value={clip.file ?? ''}>切片：{clip.title}</option>
                        ))}
                        {masterPath && <option value={masterPath}>成片 / 源素材</option>}
                      </select>
                      {mode === 'digital_human' ? (
                        <label className="wb-consent">
                          <input
                            type="checkbox"
                            checked={autoPersona}
                            onChange={(e) => setAutoPersona(e.target.checked)}
                          />
                          根据内容自动匹配 AI 合成形象
                        </label>
                      ) : null}
                      {!autoPersona || mode !== 'digital_human' ? (
                        <select value={selectedAssetId} onChange={(e) => setSelectedAssetId(e.target.value)}>
                          <option value="">选择登记素材</option>
                          {generationAssets.filter((asset) => asset.kind === mode).map((asset) => (
                            <option key={asset.id} value={asset.id}>{asset.name}</option>
                          ))}
                        </select>
                      ) : null}
                      {mode === 'digital_human' && (
                        <input value={textPrompt} onChange={(e) => setTextPrompt(e.target.value)} placeholder="可留空；默认使用切片原音频驱动口型" />
                      )}
                      <button
                        type="submit"
                        disabled={generationBusy || !generationSource || (!autoPersona && mode === 'digital_human' && !selectedAssetId)}
                      >
                        {generationBusy ? '生成中…' : mode === 'digital_human' && autoPersona ? '自动数字人切片（原音频口型）' : '开始合成（带 AI 标识）'}
                      </button>
                      <small className="wb-hint">
                        输出到任务目录 generation/；自动形象只使用 AI 合成虚构人物，不抓取真人；D-ID 云端口型使用切片原音频。
                      </small>
                    </form>
                  </div>

                  {generationError && <div className="wb-error">{generationError}</div>}

                  <div className="wb-generation-list">
                    <h4>素材登记（{generationAssets.length}）</h4>
                    {generationAssets.length === 0 && <p className="wb-hint">还没有登记素材。</p>}
                    {generationAssets.map((asset) => (
                      <div key={asset.id} className="wb-generation-item">
                        <div>
                          <strong>{asset.name}</strong>
                          <small>{asset.kind} · 来源：{asset.originalSource} · 授权：{asset.license}</small>
                        </div>
                        <button type="button" onClick={() => void api.wbDeleteGenerationAsset(asset.id).then(() => reloadGeneration())}>删除</button>
                      </div>
                    ))}
                  </div>

                  <div className="wb-generation-list">
                    <h4>生成产物（{generationRuns.length}）</h4>
                    {generationRuns.length === 0 && <p className="wb-hint">还没有生成产物。</p>}
                    {generationRuns.map((run) => (
                      <div key={run.id} className="wb-generation-item">
                        <div>
                          <strong>{run.mode} · {run.status === 'succeeded' ? '成功' : '失败'}</strong>
                          <small>{run.message ?? run.outputPath}</small>
                        </div>
                        {run.status === 'succeeded' && (
                          <button type="button" onClick={() => void api.wbRevealGenerationRun(run.id)}>打开</button>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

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
                {task.status === 'ready' && copyIssues.length > 0 && (
                  <div className="wb-copy-warning" role="alert">
                    <span>文案未补全：{copyIssues.join('、')}</span>
                    <button type="button" onClick={() => setClipTab('copy')}>去补全</button>
                  </div>
                )}
                <button
                  type="button"
                  className="primary-button"
                  disabled={task.status === 'confirmed' || confirming || copyIssues.length > 0}
                  onClick={() => void confirm()}
                >
                  {task.status === 'confirmed'
                    ? '已确认 ✓'
                    : confirming
                      ? '确认中…'
                      : '确认待发布包'}
                </button>
                <span className="wb-hint">确认后写入 manifest.json，作为发布（二期）的输入</span>
              </div>
            </>
          )}

          {task.status === 'failed' && (
            <div className="wb-error">
              <button type="button" onClick={() => void api.wbRetryTask(task.id).then(onChanged)}>
                重试失败步骤
              </button>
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


const publishStatusLabels: Record<string, string> = {
  pending: '待发布',
  running: '发布中',
  succeeded: '已发布',
  failed: '失败'
}

const channelLabels: Record<string, string> = {
  wechat_service_api: '官方 API',
  browser_rpa: '浏览器 RPA'
}

function PublishPackageCard(props: {
  pkg: PublishPackage
  api: typeof window.leedesk
  highlighted: boolean
  onChanged: () => void
}): JSX.Element {
  const { pkg, api, highlighted, onChanged } = props
  const [selected, setSelected] = useState<WbPlatform[]>([])
  const selectedCopyIssues = selectedPlatformCopyIssues(selected, pkg.copy)
  const [publishing, setPublishing] = useState(false)
  const [publishMediaPath, setPublishMediaPath] = useState(pkg.mediaPath)

  const [showMediaPreview, setShowMediaPreview] = useState(false)
  const [showClipPreviews, setShowClipPreviews] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [generationInfo, setGenerationInfo] = useState<GenerationWorkspaceInfo | null>(null)
  const [generationRuns, setGenerationRuns] = useState<GenerationRun[]>([])
  const [generationBusyId, setGenerationBusyId] = useState<string | null>(null)
  const [generationError, setGenerationError] = useState<string | null>(null)

  useEffect(() => {
    void api.wbGenerationInfo().then(setGenerationInfo)
    void api.wbListGenerationRuns().then(setGenerationRuns)
  }, [api])

  const generateDigitalHuman = async (clip: WbClip): Promise<void> => {
    if (!clip.file || generationBusyId) return
    setGenerationBusyId(clip.title)
    setGenerationError(null)
    try {
      await api.wbCreateGenerationRun({
        taskId: pkg.id,
        taskName: pkg.name,
        taskDir: pkg.dir,
        sourcePath: clip.file,
        mode: 'digital_human',
        assetIds: [],
        autoPersona: true,
        personaQuery: [clip.reason, clip.title, pkg.name, pkg.copy.douyin.tags, pkg.copy.xiaohongshu.tags]
          .filter(Boolean)
          .join(' ')
      })
      setGenerationRuns(await api.wbListGenerationRuns())
    } catch (err) {
      setGenerationError(err instanceof Error ? err.message : String(err))
    } finally {
      setGenerationBusyId(null)
    }
  }

  const togglePlatform = (platform: WbPlatform): void => {
    setSelected((current) => (
      current.includes(platform)
        ? current.filter((item) => item !== platform)
        : [...current, platform]
    ))
  }

  const publish = async (): Promise<void> => {
    setPublishing(true)
    setError(null)
    try {
      await api.wbPublishPackage(pkg.id, selected, publishMediaPath)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      onChanged()
    } finally {
      setPublishing(false)
    }
  }

  const retryFailed = async (): Promise<void> => {
    setPublishing(true)
    setError(null)
    try {
      await api.wbRetryPublishPackage(pkg.id, publishMediaPath)
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      onChanged()
    } finally {
      setPublishing(false)
    }
  }

  return (
    <article
      id={`publish-${pkg.id}`}
      className={[
      'wb-package',
      `wb-package-${pkg.status}`,
      highlighted ? 'wb-notification-highlight' : ''
    ].filter(Boolean).join(' ')}>
      <header className="wb-section-head">
        <div>
          <strong>{pkg.name}</strong>
          <small>确认于 {formatTime(pkg.confirmedAt)} · {pkg.clips.length} 条切片</small>
        </div>
        <div className="wb-file-actions">
          <button type="button" onClick={() => void api.wbReveal(pkg.dir)}>打开发布目录</button>
          <button type="button" onClick={() => void api.wbReveal(pkg.mediaPath)}>打开成片</button>
          <span className={`wb-status wb-status-${pkg.status}`}>
            {publishStatusLabels[pkg.status] ?? pkg.status}
          </span>
        </div>
      </header>

      <section className="wb-package-preview">
        <div className="wb-section-head">
          <h4>发布媒体</h4>
          <small>服务号固定使用播客正片，不受此选择影响。</small>
        </div>
        <div className="wb-package-media-select">
          <span>目标媒体</span>
          <select
            value={publishMediaPath}
            disabled={publishing}
            onChange={(event) => setPublishMediaPath(event.target.value)}
          >
            <option value={pkg.mediaPath}>
              {pkg.mediaType === 'master' ? '播客正片' : '源素材'} · {mediaFileName(pkg.mediaPath)}
            </option>
            {pkg.clips.filter((clip) => clip.file).map((clip) => (
              <option key={clip.index} value={clip.file}>
                {clip.title} · {mediaFileName(clip.file ?? '')}
              </option>
            ))}
          </select>
        </div>
        <code>{publishMediaPath}</code>
      </section>

      <section className="wb-package-preview">
        <div className="wb-section-head">
          <h4>目标媒体预览</h4>
          <button
            type="button"
            onClick={() => setShowMediaPreview((current) => !current)}
          >
            {showMediaPreview ? '收起成片预览' : '查看成片预览'}
          </button>
        </div>
        {!showMediaPreview ? (
          <small>点击「查看成片预览」后加载本地文件。</small>
        ) : isAudioMediaPath(publishMediaPath) ? (
          <audio
            className="wb-package-media-audio"
            controls
            preload="metadata"
            src={clipUrl(publishMediaPath)}
          />
        ) : (
          <video
            className="wb-package-media-video"
            controls
            preload="metadata"
            src={clipUrl(publishMediaPath)}
          />
        )}
      </section>

      <section className="wb-package-preview">
        <div className="wb-section-head">
          <h4>切片预览</h4>
          {pkg.clips.some((clip) => clip.file) && (
            <button
              type="button"
              onClick={() => setShowClipPreviews((current) => !current)}
            >
              {showClipPreviews ? '收起预览' : '查看切片预览'}
            </button>
          )}
        </div>
        {!pkg.clips.some((clip) => clip.file) ? (
          <small>暂未找到已渲染切片文件，请在任务页渲染或重新扫描发布包。</small>
        ) : showClipPreviews ? (
          <div className="wb-package-preview-grid">
            {pkg.clips.filter((clip) => clip.file).map((clip) => (
              <figure key={clip.index} className="wb-package-preview-item">
                <video
                  className="wb-package-preview-video"
                  controls
                  preload="metadata"
                  src={clipUrl(clip.file ?? '')}
                />
                <figcaption>
                  {clip.title} · {Math.round(clip.end - clip.start)}s
                </figcaption>
              </figure>
            ))}
          </div>
        ) : (
          <small>点击「查看切片预览」后加载本地视频。</small>
        )}
      </section>

      <section className="wb-package-copy-preview">
        <h4>四平台文案</h4>
        <div className="wb-package-copy-grid">
          {platformMeta.map(({ key, label }) => (
            <PublishCopyBlock
              key={key}
              label={label}
              doc={pkg.copy[key]}
            />
          ))}
        </div>
      </section>

      <section className="wb-package-generation">
        <h4>自动数字人切片</h4>
        {generationInfo && (
          <small>
            外部模型：{digitalHumanStatusLabels[generationInfo.digitalHuman.status]}
            {generationInfo.digitalHuman.message ? ` · ${generationInfo.digitalHuman.message}` : ''}
          </small>
        )}
        {pkg.clips.some((clip) => clip.file) ? (
          <div className="wb-package-generation-list">
            {pkg.clips.filter((clip) => clip.file).map((clip) => {
              const run = generationRuns.find((item) =>
                item.taskId === pkg.id &&
                item.mode === 'digital_human' &&
                item.sourcePath === clip.file &&
                item.status === 'succeeded'
              )
              return (
                <div key={clip.index} className="wb-package-generation-item">
                  <div>
                    <strong>{clip.title}</strong>
                    <small>{Math.round(clip.end - clip.start)}s · 原音频口型</small>
                    {run && <small>已生成：{run.outputPath}</small>}
                  </div>
                  <button
                    type="button"
                    disabled={generationBusyId === clip.title}
                    onClick={() => void generateDigitalHuman(clip)}
                  >
                    {generationBusyId === clip.title ? '生成中…' : run ? '重新生成' : '自动数字人'}
                  </button>
                </div>
              )
            })}
          </div>
        ) : (
          <small>暂未找到已渲染切片文件，请在任务页渲染或重新扫描发布包。</small>
        )}
        {generationError && <small className="wb-error-text">{generationError}</small>}
      </section>

      <div className="wb-platform-grid">
        {platformMeta.map(({ key, label }) => {
          const state = pkg.platforms[key]
          return (
            <label key={key} className="wb-platform-state">
              <input
                type="checkbox"
                checked={selected.includes(key)}
                disabled={state.status === 'running' || publishing}
                onChange={() => togglePlatform(key)}
              />
              <span>{label}</span>
              <small>{channelLabels[state.channel]}</small>
              <em className={`wb-status wb-status-${state.status}`}>
                {publishStatusLabels[state.status] ?? state.status}
              </em>
              {state.url && (
                <>
                  <small>{state.url}</small>
                  <button
                    type="button"
                    onClick={(event) => {
                      event.preventDefault()
                      void api.openLink(state.url!)
                    }}
                  >
                    打开链接
                  </button>
                </>
              )}
              {state.message && <small>{state.message}</small>}
            </label>
          )
        })}
      </div>

      <div className="wb-package-actions">
        {selectedCopyIssues.length > 0 && (
          <div className="wb-copy-warning" role="alert">
            <span>文案未补全：{selectedCopyIssues.join('、')}</span>
          </div>
        )}
        <button
          type="button"
          className="primary-button"
          disabled={selected.length === 0 || selectedCopyIssues.length > 0 || publishing}
          onClick={() => void publish()}
        >
          {publishing ? '发布中…' : '发起发布'}
        </button>
        {pkg.status === 'failed' && !publishing && (
          <button type="button" onClick={() => void retryFailed()}>
            重试失败平台
          </button>
        )}
        {error && <span className="wb-error-text">{error}</span>}
      </div>
    </article>
  )
}


function formatMetric(value: number): string {
  return value.toLocaleString('zh-CN')
}

function AnalyticsCommentRow(props: {
  comment: AnalyticsComment
  onChanged: () => void
  onError: (message: string) => void
}): JSX.Element {
  const { comment, onChanged, onError } = props
  const [reply, setReply] = useState(comment.confirmedReply ?? comment.replySuggestion ?? '')
  const [busy, setBusy] = useState(false)
  const statusLabel: Record<string, string> = {
    pending: '待建议', suggested: '建议待确认', confirmed: '已人工确认',
    sent: '已发送', skipped: '已跳过'
  }

  const run = async (action: () => Promise<unknown>): Promise<void> => {
    setBusy(true)
    try {
      await action()
      onChanged()
    } catch (error) {
      onError(error instanceof Error ? error.message : String(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <article className="wb-comment">
      <header>
        <strong>{comment.author}</strong>
        <span className={`wb-status wb-status-${comment.status === 'confirmed' ? 'succeeded' : comment.status === 'sent' ? 'succeeded' : comment.status === 'skipped' ? 'pending' : 'pending'}`}>
          {statusLabel[comment.status] ?? comment.status}
        </span>
      </header>
      <p>{comment.text}</p>
      {comment.externalCommentId && <small>平台评论 ID：{comment.externalCommentId}</small>}
      <textarea value={reply} rows={2} onChange={(e) => setReply(e.target.value)} placeholder="回复建议（不自动发送）" />
      <div className="wb-file-actions">
        <button type="button" disabled={busy} onClick={() => void run(() => window.leedesk.wbSuggestCommentReply(comment.id, reply))}>保存建议</button>
        <button type="button" disabled={busy || !reply.trim()} onClick={() => void run(() => window.leedesk.wbConfirmCommentReply(comment.id, reply))}>人工确认</button>
        {comment.status === 'confirmed' && (
          <button type="button" disabled={busy} onClick={() => void run(() => window.leedesk.wbSendCommentReply(comment.id))}>发送已确认回复</button>
        )}
        <button type="button" disabled={busy} onClick={() => void run(() => window.leedesk.wbSkipComment(comment.id))}>跳过</button>
      </div>
      {comment.confirmedAt && <small>人工确认时间：{formatTime(comment.confirmedAt)}</small>}
    </article>
  )
}

type CollectActionKey = 'metrics' | 'comments' | 'browser'

type CollectActionState = {
  busy: boolean
  tone: 'success' | 'error'
  message: string
}

function AnalyticsRecordRow(props: {
  record: AnalyticsRecord
  onChanged: () => void
  onError: (message: string) => void
}): JSX.Element {
  const { record, onChanged, onError } = props
  const [actionStates, setActionStates] = useState<Partial<Record<CollectActionKey, CollectActionState>>>({})
  const isBusy = Object.values(actionStates).some((state) => state?.busy)
  const sourceLabels: Record<string, string> = {
    manual_import: '手动导入', platform_api: '平台接口', browser_rpa: '浏览器采集'
  }

  const setActionState = (key: CollectActionKey, state: CollectActionState | null): void => {
    setActionStates((current) => {
      const next = { ...current }
      if (state) next[key] = state
      else delete next[key]
      return next
    })
  }

  const run = async (
    key: CollectActionKey,
    successMessage: string,
    action: () => Promise<unknown>
  ): Promise<void> => {
    setActionState(key, { busy: true, tone: 'success', message: '采集中…' })
    try {
      await action()
      setActionState(key, { busy: false, tone: 'success', message: successMessage })
      onChanged()
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      setActionState(key, { busy: false, tone: 'error', message })
      onError(message)
    }
  }

  const closeActionState = (key: CollectActionKey): void => setActionState(key, null)

  return (
    <article className="wb-record">
      <div>
        <strong>{record.contentTitle}</strong>
        <small>
          {record.platform === 'douyin' ? '抖音' : record.platform === 'xiaohongshu' ? '小红书' : record.platform === 'shipinhao' ? '视频号' : '服务号'}
          {' · '}{sourceLabels[record.source] ?? record.source} · 采集时间 {formatTime(record.capturedAt)}
        </small>
        <small>播放 {formatMetric(record.metrics.views)} · 点赞 {formatMetric(record.metrics.likes)} · 评论 {formatMetric(record.metrics.comments)} · 分享 {formatMetric(record.metrics.shares)}</small>
        <small>收藏 {formatMetric(record.metrics.saves)} · 点击 {formatMetric(record.metrics.clicks)} · 转化 {formatMetric(record.metrics.conversions)} · 收益 {formatMetric(record.metrics.revenue)}</small>
        {record.externalContentId && <small>平台内容 ID：{record.externalContentId}</small>}
        {record.contentUrl && <small>内容链接：{record.contentUrl}</small>}
      </div>
      <div className="wb-record-feedback">
        {record.platform === 'fuwuhao' ? (
          <div className="wb-record-actions">
            <button
              type="button"
              disabled={isBusy}
              aria-busy={actionStates.metrics?.busy ?? false}
              title="通过服务号官方 API 采集表现数据"
              onClick={() => void run('metrics', '表现数据采集成功', () => window.leedesk.wbCollectServiceAccountMetrics(record.id))}
            >
              {actionStates.metrics?.busy ? '表现采集中…' : '官方采集'}
            </button>
            <button
              type="button"
              disabled={isBusy}
              aria-busy={actionStates.comments?.busy ?? false}
              title="通过服务号官方 API 采集评论"
              onClick={() => void run('comments', '评论采集成功', () => window.leedesk.wbCollectServiceAccountComments(record.id))}
            >
              {actionStates.comments?.busy ? '评论采集中…' : '采集评论'}
            </button>
          </div>
        ) : (
          <div className="wb-record-actions">
            <button
              type="button"
              disabled={isBusy}
              aria-busy={actionStates.browser?.busy ?? false}
              onClick={() => void run('browser', '浏览器采集成功', () => window.leedesk.wbCollectAnalyticsRecord(record.id))}
            >
              {actionStates.browser?.busy ? '采集中…' : '浏览器采集'}
            </button>
          </div>
        )}
        {(['metrics', 'comments', 'browser'] as CollectActionKey[]).map((key) => {
          const state = actionStates[key]
          if (!state?.message || state.busy) return null
          return (
            <div
              key={key}
              className={`wb-collect-state wb-collect-state-${state.tone}`}
              role={state.tone === 'error' ? 'alert' : 'status'}
            >
              <span>{state.message}</span>
              <button type="button" className="wb-collect-state-close" onClick={() => closeActionState(key)}>
                关闭
              </button>
            </div>
          )
        })}
      </div>
    </article>
  )
}

function AnalyticsPage(props: {
  overview: AnalyticsOverview
  onChanged: () => void
  onError: (message: string) => void
}): JSX.Element {
  const { overview, onChanged, onError } = props
  const [platformFilter, setPlatformFilter] = useState<AnalyticsPlatformFilter>('all')
  const [query, setQuery] = useState('')
  const metricLabels: Array<[keyof AnalyticsMetrics, string]> = [
    ['views', '播放'], ['likes', '点赞'], ['comments', '评论'], ['shares', '分享'],
    ['saves', '收藏'], ['clicks', '点击'], ['conversions', '转化'], ['revenue', '收益']
  ]
  const platformKeys: WbPlatform[] = ['douyin', 'xiaohongshu', 'shipinhao', 'fuwuhao']
  const platformLabels: Record<string, string> = {
    douyin: '抖音', xiaohongshu: '小红书', shipinhao: '视频号', fuwuhao: '服务号'
  }
  const viewFilter = { platform: platformFilter, query }
  const filteredRecords = filterAnalyticsRecords(overview.records, viewFilter)
  const filteredComments = filterAnalyticsComments(overview.comments, viewFilter)
  const filteredAccounts = filterAnalyticsAccounts(overview.accounts, viewFilter)

  return (
    <>
      <section className="wb-panel">
        <div className="wb-section-head">
          <h2>数据筛选</h2>
          <span>{filteredRecords.length} / {overview.records.length} 条内容</span>
        </div>
        <div className="wb-data-filter">
          <div className="wb-platform-filter">
            {(['all', ...platformKeys] as AnalyticsPlatformFilter[]).map((key) => (
              <button
                key={key}
                type="button"
                className={platformFilter === key ? 'active' : ''}
                onClick={() => setPlatformFilter(key)}
              >
                {key === 'all' ? '全部' : platformLabels[key]}
              </button>
            ))}
          </div>
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索标题、内容 ID、任务 / 包 ID、链接、评论作者或内容"
          />
        </div>
        <small className="wb-hint">汇总卡片始终展示四平台全局数据；记录、评论与账号状态跟随筛选。</small>
      </section>

      <section className="wb-panel">
        <div className="wb-section-head">
          <h2>平台表现汇总</h2>
          <span>{overview.summary.posts} 条内容</span>
        </div>
        <div className="wb-metric-grid">
          {metricLabels.map(([key, label]) => (
            <div key={key} className="wb-metric">
              <small>{label}</small>
              <strong>{formatMetric(overview.summary.metrics[key])}</strong>
            </div>
          ))}
        </div>
        <div className="wb-platform-grid">
          {platformKeys.map((platform) => (
            <div key={platform} className="wb-platform-state">
              <span>{platformLabels[platform]}</span>
              <small>{formatMetric(overview.summary.byPlatform[platform].views)} 播放 · {overview.summary.byPlatform[platform].posts} 条</small>
              <small>{formatMetric(overview.summary.byPlatform[platform].likes)} 赞 · {formatMetric(overview.summary.byPlatform[platform].comments)} 评</small>
            </div>
          ))}
        </div>
      </section>

      <section className="wb-panel">
        <div className="wb-section-head">
          <h2>表现记录</h2>
          <span>{filteredRecords.length} / {overview.records.length} 条内容</span>
        </div>
        {overview.records.length === 0 && <div className="wb-empty">还没有表现数据。</div>}
        {overview.records.length > 0 && filteredRecords.length === 0 && <div className="wb-empty">当前筛选下没有表现数据。</div>}
        <div className="wb-record-list">
          {filteredRecords.map((record) => (
            <AnalyticsRecordRow key={record.id} record={record} onChanged={onChanged} onError={onError} />
          ))}
        </div>
        <small className="wb-hint">浏览器采集只更新成功读取的指标；页面未确认成功时不会改数据。</small>
      </section>

      <section className="wb-panel">
        <div className="wb-section-head">
          <h2>评论聚合</h2>
          <span>{filteredComments.length} / {overview.comments.length} 条</span>
        </div>
        {overview.comments.length === 0 && <div className="wb-empty">还没有评论数据。</div>}
        {overview.comments.length > 0 && filteredComments.length === 0 && <div className="wb-empty">当前筛选下没有评论。</div>}
        <div className="wb-comment-list">
          {filteredComments.map((comment) => (
            <AnalyticsCommentRow key={comment.id} comment={comment} onChanged={onChanged} onError={onError} />
          ))}
        </div>
        <small className="wb-hint">评论只读聚合；回复必须人工确认。当前版本不会自动外发。</small>
      </section>

      <section className="wb-panel">
        <div className="wb-section-head">
          <h2>账号状态</h2>
          <span>{filteredAccounts.length} / {overview.accounts.length} 个账号</span>
        </div>
        {overview.accounts.length === 0 && <div className="wb-empty">还没有账号状态数据。</div>}
        {overview.accounts.length > 0 && filteredAccounts.length === 0 && <div className="wb-empty">当前筛选下没有账号状态。</div>}
        <div className="wb-account-list">
          {filteredAccounts.map((account) => (
            <article key={`${account.platform}-${account.accountName}`} className="wb-account">
              <div>
                <strong>{platformLabels[account.platform]} · {account.accountName}</strong>
                <small>登录态：{account.loginValid ? '有效' : '失效'} · 额度：{account.publishQuotaUsed}/{account.publishQuotaLimit}</small>
                {account.qualificationExpiresAt && (
                  <small>资质：{account.qualificationName} · 到期 {formatTime(account.qualificationExpiresAt)}</small>
                )}
                {account.message && <small>{account.message}</small>}
              </div>
              <span className={`wb-status ${account.loginValid ? 'wb-status-succeeded' : 'wb-status-failed'}`}>
                {account.loginValid ? '可发布' : '需处理'}
              </span>
            </article>
          ))}
        </div>
      </section>
    </>
  )
}

type WorkbenchView = 'tasks' | 'materials' | 'outputs' | 'publish' | 'settings' | 'data'

const wbNavItems: Array<{ key: WorkbenchView | 'data'; label: string; disabled?: boolean }> = [
  { key: 'tasks', label: '任务' },
  { key: 'materials', label: '素材' },
  { key: 'outputs', label: '产物' },
  { key: 'publish', label: '发布' },
  { key: 'settings', label: '设置' },
  { key: 'data', label: '数据 / 运营' }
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
  const [publishPackages, setPublishPackages] = useState<PublishPackage[]>([])
  const [publishScanning, setPublishScanning] = useState(false)
  const [publishStatusFilter, setPublishStatusFilter] = useState<PublishStatus | 'all'>('all')
  const [publishChannels, setPublishChannels] = useState<PublishChannelInfo[]>([])
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null)
  const [analyticsImporting, setAnalyticsImporting] = useState(false)
  const [analyticsExporting, setAnalyticsExporting] = useState(false)
  const [appSettings, setAppSettings] = useState<AppSettingsInfo | null>(null)
  const [settingsSaving, setSettingsSaving] = useState<'notifications' | 'login' | null>(null)
  const [highlightedTaskId, setHighlightedTaskId] = useState<string | null>(null)
  const [highlightedPackageId, setHighlightedPackageId] = useState<string | null>(null)
  const [rpaOpening, setRpaOpening] = useState<WbPlatform | null>(null)
  const [commentCheckPlatform, setCommentCheckPlatform] = useState<Exclude<WbPlatform, 'fuwuhao'>>('douyin')
  const [commentCheckExternalId, setCommentCheckExternalId] = useState('')
  const [commentCheckContentId, setCommentCheckContentId] = useState('')
  const [commentChecking, setCommentChecking] = useState(false)
  const [commentCheckResult, setCommentCheckResult] = useState<CommentRpaCheckResult | null>(null)
  const [environment, setEnvironment] = useState<EnvironmentReadiness | null>(null)
  const [environmentChecking, setEnvironmentChecking] = useState(false)
  const [environmentError, setEnvironmentError] = useState<string | null>(null)
  const [serviceChecking, setServiceChecking] = useState(false)
  const [serviceConnectivity, setServiceConnectivity] = useState<ServiceAccountConnectivity | null>(null)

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

  const reloadPublishPackages = useCallback(async () => {
    setPublishPackages(await api.wbListPublishPackages())
  }, [api])

  const syncConfirmedPublish = useCallback(async (): Promise<void> => {
    setPublishScanning(true)
    try {
      setPublishPackages(await api.wbScanPublishPackages())
      await Promise.all([reloadTasks(), reloadWorkspace()])
    } catch (error: unknown) {
      window.alert(error instanceof Error ? error.message : String(error))
    } finally {
      setPublishScanning(false)
    }
  }, [api, reloadTasks, reloadWorkspace])

  const reloadAnalytics = useCallback(async () => {
    setAnalytics(await api.wbAnalyticsOverview())
  }, [api])

  const reloadSettings = useCallback(async () => {
    setAppSettings(await api.wbGetSettings())
  }, [api])

  const checkServiceConnectivity = useCallback(async () => {
    setServiceChecking(true)
    setServiceConnectivity(null)
    try {
      setServiceConnectivity(await api.wbCheckServiceAccountConnectivity())
    } catch (error: unknown) {
      setServiceConnectivity({ ok: false, message: error instanceof Error ? error.message : String(error) })
    } finally {
      setServiceChecking(false)
    }
  }, [api])

  const reloadEnvironment = useCallback(async () => {
    setEnvironmentChecking(true)
    setEnvironmentError(null)
    try {
      setEnvironment(await api.wbEnvironmentReadiness())
    } catch (error: unknown) {
      setEnvironmentError(error instanceof Error ? error.message : String(error))
    } finally {
      setEnvironmentChecking(false)
    }
  }, [api])

  const reloadPublishChannels = useCallback(async () => {
    setPublishChannels(await api.wbPublishChannels())
  }, [api])

  useEffect(() => {
    void reloadTasks()
    return api.wbSubscribe(() => { void reloadTasks() })
  }, [api, reloadTasks])

  useEffect(() => {
    if (view === 'materials') void reloadMaterials()
    if (view === 'outputs') void reloadOutputs()
    if (view === 'settings') {
      void reloadWorkspace()
      void reloadSettings()
      void reloadEnvironment()
    }
    if (view === 'publish') {
      void reloadPublishPackages()
      void reloadPublishChannels()
    }
    if (view === 'data') void reloadAnalytics()
  }, [api, view, reloadMaterials, reloadOutputs, reloadWorkspace, reloadPublishPackages, reloadPublishChannels, reloadAnalytics, reloadSettings, reloadEnvironment])

  useEffect(() => {
    return api.wbOnNotificationActivated((notification: AppNotification) => {
      const targetId = notification.target?.id ?? null
      if (notification.target?.type === 'publish' && targetId) {
        setHighlightedTaskId(null)
        setHighlightedPackageId(targetId)
        setView('publish')
      } else if (notification.target?.type === 'task' && targetId) {
        setHighlightedPackageId(null)
        setHighlightedTaskId(targetId)
        setView('tasks')
      }
      if (!targetId) return
      window.setTimeout(() => {
        document
          .getElementById(`${notification.target?.type === 'publish' ? 'publish' : 'task'}-${targetId}`)
          ?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 120)
      window.setTimeout(() => {
        setHighlightedTaskId((current) => (current === targetId ? null : current))
        setHighlightedPackageId((current) => (current === targetId ? null : current))
      }, 2600)
    })
  }, [api])

  const filteredPublishPackages = publishPackages.filter((pkg) =>
    publishStatusFilter === 'all' ? true : pkg.status === publishStatusFilter
  )

  const publishStatusCounts = {
    all: publishPackages.length,
    pending: publishPackages.filter((pkg) => pkg.status === 'pending').length,
    running: publishPackages.filter((pkg) => pkg.status === 'running').length,
    succeeded: publishPackages.filter((pkg) => pkg.status === 'succeeded').length,
    failed: publishPackages.filter((pkg) => pkg.status === 'failed').length
  }

  const create = async (): Promise<void> => {
    setCreating(true)
    try {
      await api.wbCreate()
      await Promise.all([reloadTasks(), reloadWorkspace()])
    } finally {
      setCreating(false)
    }
  }

  const scanPublish = async (): Promise<void> => {
    setPublishScanning(true)
    try {
      setPublishPackages(await api.wbScanPublishPackages())
    } finally {
      setPublishScanning(false)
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

  const openRpaLogin = async (platform: WbPlatform): Promise<void> => {
    setRpaOpening(platform)
    try {
      await api.wbOpenRpaLogin(platform)
      await reloadPublishChannels()
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error))
    } finally {
      setRpaOpening(null)
    }
  }

  const checkCommentRpa = async (): Promise<void> => {
    if (!commentCheckExternalId.trim()) {
      setCommentCheckResult(null)
      window.alert('请填写真实平台外部评论 ID，用于打开评论页检查。')
      return
    }
    setCommentChecking(true)
    setCommentCheckResult(null)
    try {
      setCommentCheckResult(await api.wbCheckCommentRpa({
        platform: commentCheckPlatform,
        externalCommentId: commentCheckExternalId.trim(),
        contentId: commentCheckContentId.trim() || undefined
      }))
    } catch (error) {
      window.alert(error instanceof Error ? error.message : String(error))
    } finally {
      setCommentChecking(false)
    }
  }

  const saveSettings = async (
    patch: { notificationsEnabled?: boolean; openAtLogin?: boolean },
    key: 'notifications' | 'login'
  ): Promise<void> => {
    setSettingsSaving(key)
    try {
      setAppSettings(await api.wbUpdateSettings(patch))
    } finally {
      setSettingsSaving(null)
    }
  }

  return (
    <div className="wb-page">
      <header className="wb-header">
        <div>
          <h1>视频 / 播客自动化工作台</h1>
          <p>桌面主入口 · 素材接入、任务进度、产物确认与发布准备 · ⌘/Ctrl+Shift+W 快速回到这里</p>
        </div>
        {view === 'tasks' && (
          <div className="wb-toolbar">
            <button type="button" disabled={creating} onClick={() => void create()}>
              {creating ? '处理中…' : '+ 添加素材'}
            </button>
          </div>
        )}
        {view === 'publish' && (
          <div className="wb-toolbar">
            <button type="button" className="primary-button" disabled={publishScanning} onClick={() => void scanPublish()}>
              {publishScanning ? '扫描中…' : '扫描确认包'}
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
        {view === 'data' && (
          <div className="wb-toolbar">
            <button
              type="button"
              disabled={analyticsImporting || analyticsExporting}
              onClick={() => {
                setAnalyticsImporting(true)
                void api.wbImportAnalyticsSnapshot().then((result: AnalyticsOverview | null) => {
                  if (result) setAnalytics(result)
                }).finally(() => setAnalyticsImporting(false))
              }}
            >
              {analyticsImporting ? '导入中…' : '导入数据快照'}
            </button>
            <button
              type="button"
              disabled={analyticsImporting || analyticsExporting}
              onClick={() => {
                setAnalyticsExporting(true)
                void api.wbExportAnalyticsSnapshot().then((result: string | null) => {
                  if (result) window.alert(`平台数据快照已导出：${result}`)
                }).finally(() => setAnalyticsExporting(false))
              }}
            >
              {analyticsExporting ? '导出中…' : '导出数据快照'}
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
              onClick={() => setView(item.key)}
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
                  <TaskCard
                    key={task.id}
                    task={task}
                    api={api}
                    highlighted={highlightedTaskId === task.id}
                    onChanged={() => void reloadTasks()}
                    onConfirmed={syncConfirmedPublish}
                  />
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
            <>
              <section className="wb-panel">
                <div className="wb-section-head">
                  <h2>发布通道</h2>
                  <span>二期基础架构已接入</span>
                </div>
                <div className="wb-channel-grid">
                  {platformMeta.map((platform) => (
                    <article key={platform.key} className="wb-channel">
                      <h3>{platform.label}</h3>
                      <p>{platform.key === 'fuwuhao' ? '官方 API' : '浏览器 RPA'}</p>
                      {(() => {
                        const info = publishChannels.find((item) => item.platform === platform.key)
                        if (!info) return <span className="wb-status wb-status-pending">读取中</span>
                        if (!info.implemented) return <span className="wb-status wb-status-pending">适配器未接入</span>
                        return info.configured
                          ? <span className="wb-status wb-status-succeeded">
                              {platform.key === 'fuwuhao' ? '凭据已配置' : 'Profile 已准备'}
                            </span>
                          : <span className="wb-status wb-status-failed">凭据未配置</span>
                      })()}
                      {platform.key !== 'fuwuhao' && (
                        <button
                          type="button"
                          disabled={rpaOpening === platform.key}
                          onClick={() => void openRpaLogin(platform.key)}
                        >
                          {rpaOpening === platform.key ? '打开中…' : '打开登录'}
                        </button>
                      )}
                    </article>
                  ))}
                </div>
                <div className="wb-hint">
                  确认闸门保持不变；「打开登录」只打开创作平台，「发起发布」会执行真实发布。三平台 Profile 已准备不代表登录态仍有效。
                </div>
                <div className="wb-comment-check">
                  <strong>评论配置检查</strong>
                  <p>
                    只打开评论页验证登录态和选择器，不填写、不提交回复。请输入平台真实的外部评论 ID。
                  </p>
                  <div className="wb-comment-check-form">
                    <select
                      value={commentCheckPlatform}
                      onChange={(event) => {
                        setCommentCheckPlatform(event.target.value as Exclude<WbPlatform, 'fuwuhao'>)
                        setCommentCheckResult(null)
                      }}
                    >
                      <option value="douyin">抖音</option>
                      <option value="xiaohongshu">小红书</option>
                      <option value="shipinhao">视频号</option>
                    </select>
                    <input
                      value={commentCheckExternalId}
                      onChange={(event) => setCommentCheckExternalId(event.target.value)}
                      placeholder="外部评论 ID"
                    />
                    <input
                      value={commentCheckContentId}
                      onChange={(event) => setCommentCheckContentId(event.target.value)}
                      placeholder="内容 ID（可选）"
                    />
                    <button
                      type="button"
                      disabled={commentChecking}
                      onClick={() => void checkCommentRpa()}
                    >
                      {commentChecking ? '检查中…' : '检查配置'}
                    </button>
                  </div>
                  {commentCheckResult && (
                    <div className="wb-comment-check-result">
                      <span className="wb-status wb-status-succeeded">检查通过</span>
                      <small>{commentCheckResult.message}</small>
                      <small>页面：{commentCheckResult.url}</small>
                    </div>
                  )}
                </div>
              </section>

              <section className="wb-panel">
                <div className="wb-section-head">
                  <h2>待发布包</h2>
                  <span>{filteredPublishPackages.length} / {publishPackages.length} 个</span>
                </div>
                <div className="wb-status-filter">
                  {([
                    ['all', '全部'],
                    ['pending', '待发布'],
                    ['running', '发布中'],
                    ['succeeded', '已发布'],
                    ['failed', '失败']
                  ] as Array<[PublishStatus | 'all', string]>).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={publishStatusFilter === key ? 'active' : ''}
                      onClick={() => setPublishStatusFilter(key)}
                    >
                      {label} {publishStatusCounts[key]}
                    </button>
                  ))}
                </div>
                {publishPackages.length === 0 && (
                  <div className="wb-empty">
                    还没有确认包。任务在侧滑面板确认后会自动导入发布层。
                  </div>
                )}
                {publishPackages.length > 0 && filteredPublishPackages.length === 0 && (
                  <div className="wb-empty">当前筛选下没有发布包。</div>
                )}
                <div className="wb-package-list">
                  {filteredPublishPackages.map((pkg) => (
                    <PublishPackageCard
                      key={pkg.id}
                      pkg={pkg}
                      api={api}
                      highlighted={highlightedPackageId === pkg.id}
                      onChanged={() => void reloadPublishPackages()}
                    />
                  ))}
                </div>
              </section>
            </>
          )}

          {view === 'data' && analytics && (
            <AnalyticsPage
              overview={analytics}
              onChanged={() => void reloadAnalytics()}
              onError={(message) => window.alert(message)}
            />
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
              </div>
              <div className="wb-toggle-grid">
                <div>
                  <strong>系统通知</strong>
                  <p>任务完成 / 待确认 / 失败 / 发布结果简要通知</p>
                </div>
                <button
                  type="button"
                  className={appSettings?.settings.notificationsEnabled ? 'active' : ''}
                  disabled={settingsSaving === 'notifications'}
                  onClick={() => void saveSettings(
                    { notificationsEnabled: !(appSettings?.settings.notificationsEnabled ?? true) },
                    'notifications'
                  )}
                >
                  {settingsSaving === 'notifications' ? '保存中…' : appSettings?.settings.notificationsEnabled ? '已开启' : '已关闭'}
                </button>
              </div>
              <div className="wb-toggle-grid">
                <div>
                  <strong>开机自启</strong>
                  <p>登录系统后自动启动 LeeDesk 托盘</p>
                </div>
                <button
                  type="button"
                  className={appSettings?.settings.openAtLogin ? 'active' : ''}
                  disabled={settingsSaving === 'login'}
                  onClick={() => void saveSettings(
                    { openAtLogin: !(appSettings?.settings.openAtLogin ?? true) },
                    'login'
                  )}
                >
                  {settingsSaving === 'login' ? '保存中…' : appSettings?.settings.openAtLogin ? '已开启' : '已关闭'}
                </button>
              </div>
              <div className="wb-setting-grid">
                <label>设置文件<code>{appSettings?.settingsFile ?? '…'}</code></label>
              </div>
              <section className="wb-readiness">
                <div className="wb-section-head">
                  <h3>真实环境就绪检查</h3>
                  <button type="button" disabled={environmentChecking} onClick={() => void reloadEnvironment()}>
                    {environmentChecking ? '检查中…' : '重新检查'}
                  </button>
                </div>
                {environmentError && <div className="wb-status wb-status-failed">{environmentError}</div>}
                <ul className="wb-readiness-list">
                  {(environment?.checks ?? []).map((check) => (
                    <li key={check.id}>
                      <div>
                        <strong>{check.label}</strong>
                        <small>{check.detail}</small>
                        {check.remediation && <small>处理：{check.remediation}</small>}
                      </div>
                      <span className={`wb-status ${check.status === 'ready' ? 'wb-status-succeeded' : check.status === 'attention' ? 'wb-status-pending' : 'wb-status-failed'}`}>
                        {check.status === 'ready' ? '就绪' : check.status === 'attention' ? '注意' : '阻塞'}
                      </span>
                    </li>
                  ))}
                  {environment === null && !environmentError && <li><small>{environmentChecking ? '检查中…' : '未检查'}</small></li>}
                  {environment && (
                    <li>
                      <div><small>{environment.ready ? '真实环境就绪检查通过。' : environment.checks.some((check) => check.status === 'blocked') ? '存在阻塞项；请先处理后重新检查。' : '存在注意项；建议处理后重新检查。'}</small></div>
                      <span className={`wb-status ${environment.ready ? 'wb-status-succeeded' : environment.checks.some((check) => check.status === 'blocked') ? 'wb-status-failed' : 'wb-status-pending'}`}>{environment.ready ? '通过' : environment.checks.some((check) => check.status === 'blocked') ? '阻塞' : '注意'}</span>
                    </li>
                  )}
                </ul>
              </section>
              <section className="wb-readiness">
                <div className="wb-section-head">
                  <h3>服务号连通性</h3>
                  <button type="button" disabled={serviceChecking} onClick={() => void checkServiceConnectivity()}>
                    {serviceChecking ? '检查中…' : '检查微信 API'}
                  </button>
                </div>
                {serviceConnectivity ? (
                  <div className="wb-readiness-list">
                    <li>
                      <div>
                        <strong>{serviceConnectivity.ok ? '微信 API 可访问' : '微信 API 阻塞'}</strong>
                        <small>{serviceConnectivity.ok ? `API 地址：${serviceConnectivity.apiBase ?? ''}` : serviceConnectivity.message ?? ''}</small>
                        {serviceConnectivity.ok && serviceConnectivity.tokenExpiresAt && <small>Token 到期：{formatTime(serviceConnectivity.tokenExpiresAt)}</small>}
                      </div>
                      <span className={`wb-status ${serviceConnectivity.ok ? 'wb-status-succeeded' : 'wb-status-failed'}`}>{serviceConnectivity.ok ? '通过' : '失败'}</span>
                    </li>
                  </div>
                ) : (
                  <div className="wb-hint">只请求 access token，不发布、不拉评论、不显示 token。</div>
                )}
              </section>
              <div className="wb-hint">渲染引擎可在任务内选择 ffmpeg 无头渲染或剪映草稿。</div>
            </section>
          )}
        </main>
      </div>
    </div>
  )
}
