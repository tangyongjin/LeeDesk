import { BrowserWindow, app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import type {
  WbClip,
  WbCopy,
  WbOutputFile,
  WbOutputGroup,
  WbStep,
  WbMaterialFile,
  WbWorkspaceInfo,
  WorkbenchTask
} from '../../shared/types'
import { emptyWbCopy } from '../../shared/types'
import { notifyTaskFailed, notifyTaskReady } from '../notifications'

const PROJECT_ROOT = path.resolve(app.getAppPath(), '..')
const WORKSPACE = process.env['WB_ROOT']
  ?? (app.isPackaged
    ? path.join(app.getPath('userData'), 'workbench')
    : path.join(PROJECT_ROOT, 'workbench'))
const SKILL_SCRIPTS = path.join(os.homedir(), '.agents/skills/media-workbench/scripts')
const UV_BIN = fs.existsSync(path.join(os.homedir(), '.local/bin/uv'))
  ? path.join(os.homedir(), '.local/bin/uv')
  : 'uv'

const AUDIO_EXTS = new Set(['.mp3', '.wav', '.m4a', '.flac', '.aac', '.ogg', '.opus'])
const VIDEO_EXTS = new Set(['.mp4', '.mov', '.mkv', '.webm', '.m4v', '.avi'])

const TASKS_FILE = path.join(WORKSPACE, 'tasks.json')

const PLATFORMS: Array<{ key: keyof WbCopy; label: string; file: string }> = [
  { key: 'douyin', label: '抖音', file: 'douyin' },
  { key: 'xiaohongshu', label: '小红书', file: 'xiaohongshu' },
  { key: 'shipinhao', label: '微信视频号', file: 'shipinhao' },
  { key: 'fuwuhao', label: '微信服务号', file: 'fuwuhao' }
]

let tasks: WorkbenchTask[] = []
let tasksChangedHandler: (() => void) | null = null

const INBOX_EVENT_DELAY_MS = 180
const INBOX_STABLE_DELAY_MS = 120
let inboxWatcher: fs.FSWatcher | null = null
let inboxScanTimer: NodeJS.Timeout | null = null
let inboxWatchActive = false
let inboxScanning = false

// ---------- 持久化 ----------

export function loadTasks(): void {
  try {
    const parsed = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf-8')) as unknown
    if (!Array.isArray(parsed)) throw new TypeError('tasks.json 不是数组')
    tasks = parsed as WorkbenchTask[]
  } catch {
    // 损坏现场必须保留，避免下次写入把可恢复的数据覆盖掉。
    if (fs.existsSync(TASKS_FILE)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      const backupPath = `${TASKS_FILE}.corrupt-${stamp}-${randomUUID().slice(0, 8)}`
      fs.renameSync(TASKS_FILE, backupPath)
    }
    tasks = []
  }
}

function persist(): void {
  fs.mkdirSync(WORKSPACE, { recursive: true })
  const tempPath = `${TASKS_FILE}.tmp-${process.pid}-${randomUUID().slice(0, 8)}`
  fs.writeFileSync(tempPath, JSON.stringify(tasks, null, 2))
  fs.renameSync(tempPath, TASKS_FILE)
}

function notify(): void {
  persist()
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('wb:tasks-updated')
  }
  tasksChangedHandler?.()
}

function touch(task: WorkbenchTask): void {
  task.updatedAt = new Date().toISOString()
  notify()
}

function step(status: WbStep['status'], log?: string): WbStep {
  return { status, log }
}

// ---------- 任务创建 ----------

function uniqueDir(base: string): string {
  let dir = base
  let n = 2
  while (fs.existsSync(dir)) {
    dir = `${base}-${n}`
    n += 1
  }
  return dir
}

export function createTask(sourcePath: string): WorkbenchTask | null {
  const ext = path.extname(sourcePath).toLowerCase()
  const hasVideo = VIDEO_EXTS.has(ext)
  if (!hasVideo && !AUDIO_EXTS.has(ext)) return null

  const date = new Date().toISOString().slice(0, 10)
  const name = path.basename(sourcePath, path.extname(sourcePath))
  const dir = uniqueDir(path.join(WORKSPACE, 'output', `${date}-${name}`))
  fs.mkdirSync(dir, { recursive: true })

  // inbox 里的文件直接移动进任务目录；外部文件复制
  const inboxRoot = path.join(WORKSPACE, 'inbox')
  const relative = path.relative(inboxRoot, sourcePath)
  const dest = path.join(dir, path.basename(sourcePath))
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    fs.renameSync(sourcePath, dest)
  } else {
    fs.copyFileSync(sourcePath, dest)
  }

  const now = new Date().toISOString()
  const task: WorkbenchTask = {
    id: randomUUID(),
    name,
    sourcePath: dest,
    dir,
    hasVideo,
    status: 'running',
    steps: {
      transcribe: step('pending'),
      master: step('pending'),
      clips: step('pending'),
      drafts: step('pending')
    },
    clips: [],
    copy: JSON.parse(JSON.stringify(emptyWbCopy)) as WbCopy,
    createdAt: now,
    updatedAt: now
  }
  tasks.unshift(task)
  touch(task)
  startTranscribe(task)
  return task
}

// ---------- 引擎调用 ----------

interface RunResult {
  code: number
  stdout: string
  stderr: string
}

function runEngine(
  task: WorkbenchTask,
  args: string[],
  onDone: (task: WorkbenchTask, result: RunResult) => void
): void {
  const child = spawn(UV_BIN, ['run', ...args], {
    cwd: SKILL_SCRIPTS,
    env: { ...process.env, WB_ROOT: WORKSPACE, HF_ENDPOINT: 'https://hf-mirror.com' }
  })
  let stdout = ''
  let stderr = ''
  child.stdout.on('data', (d: Buffer) => { stdout += d.toString() })
  child.stderr.on('data', (d: Buffer) => { stderr += d.toString() })
  child.on('error', (err) => {
    onDone(task, { code: -1, stdout, stderr: String(err) })
  })
  child.on('close', (code) => {
    onDone(task, { code: code ?? -1, stdout, stderr })
  })
}

function lastJsonLine(text: string): Record<string, unknown> | null {
  const lines = text.trim().split('\n')
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const line = lines[i].trim()
    if (line.startsWith('{')) {
      try {
        return JSON.parse(line) as Record<string, unknown>
      } catch {
        // 继续向前找
      }
    }
  }
  return null
}

function clipLog(text: string, limit = 1500): string {
  return text.length > limit ? `…${text.slice(-limit)}` : text
}

function textSnippet(text: string, limit = 70): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  return clean.length > limit ? `${clean.slice(0, limit)}…` : clean
}

function generateCandidates(task: WorkbenchTask): void {
  if (!task.transcriptPath || !fs.existsSync(task.transcriptPath)) return

  try {
    const transcript = JSON.parse(
      fs.readFileSync(task.transcriptPath, 'utf-8')
    ) as {
      duration?: number
      segments?: Array<{ start: number; end: number; text: string }>
    }
    const segments = transcript.segments ?? []
    const duration = transcript.duration
      ? Number(transcript.duration)
      : segments.reduce((max, seg) => Math.max(max, seg.end), 0)
    if (segments.length === 0 || duration <= 0) return

    const cfg = readConfig()
    const count = 3
    const minS = cfg && cfg.clips ? Number(cfg.clips.min_s ?? 30) : 30
    const maxS = cfg && cfg.clips ? Number(cfg.clips.max_s ?? 90) : 90
    const candidates: WbClip[] = []

    for (let i = 0; i < count; i += 1) {
      const target = duration * (i + 1) / (count + 1)
      const seed = segments.reduce((best, seg) =>
        Math.abs((seg.start + seg.end) / 2 - target)
          < Math.abs((best.start + best.end) / 2 - target)
          ? seg
          : best
      , segments[0])
      const window = Math.min(maxS, Math.max(minS, seed.end - seed.start || minS))
      const start = Math.max(0, Math.min(seed.start, duration - window))
      const end = Math.min(duration, start + window)
      const body = segments
        .filter((seg) => seg.end > start && seg.start < end)
        .map((seg) => seg.text)
        .join('')
      candidates.push({
        index: i + 1,
        title: `高光片段${i + 1}`,
        start: Math.round(start * 10) / 10,
        end: Math.round(end * 10) / 10,
        reason: textSnippet(body, 70)
      })
    }

    task.clips = candidates
    const allText = segments.map((seg) => seg.text).join(' ').replace(/\s+/g, ' ').trim()
    const firstText = textSnippet(allText, 90)
    task.copy = {
      douyin: {
        title: firstText,
        body: allText.slice(0, 180),
        tags: '#播客 #知识分享 #高光',
        cover: '值得反复听的高光片段'
      },
      xiaohongshu: {
        title: firstText,
        body: `这期播客里最值得记住的几点：\n\n1. ${textSnippet(allText, 50)}\n2. 观点清晰，适合边听边记录\n3. 保存下来，反复看`,
        tags: '#播客笔记 #成长思考 #知识分享',
        cover: '播客高光笔记'
      },
      shipinhao: {
        title: firstText,
        body: `本期高光：${textSnippet(allText, 120)}\n完整内容值得一听。`,
        tags: '#播客 #视频号',
        cover: '本期高光'
      },
      fuwuhao: {
        title: firstText,
        body: `【本期要点】\n${allText.slice(0, 500)}\n\n完整播客与切片已整理在工作台。`,
        tags: '#播客',
        cover: '本期播客'
      }
    }
    saveCopy(task, task.copy)
  } catch {
    task.clips = []
  }
}

// ---------- 各步骤 ----------

export function startTranscribe(task: WorkbenchTask): void {
  task.steps.transcribe = step('running')
  touch(task)

  runEngine(task, [
    'wb_transcribe.py',
    '--input', task.sourcePath,
    '--out', path.join(task.dir, 'transcript.json')
  ], (t, r) => {
    if (r.code !== 0) {
      t.steps.transcribe = step('failed', clipLog(r.stderr))
      t.status = 'failed'
      touch(t)
      notifyTaskFailed(t, '转写')
      return
    }
    const out = lastJsonLine(r.stdout)
    t.transcriptPath = path.join(t.dir, 'transcript.json')
    t.steps.transcribe = step('done')

    if (t.hasVideo) {
      t.steps.master = step('skipped', '视频素材不处理播客正片')
      generateCandidates(t)
      t.status = 'ready'
      touch(t)
      notifyTaskReady(t)
    } else {
      startMaster(t)
    }
    void out
  })
}

export function startMaster(task: WorkbenchTask): void {
  task.steps.master = step('running')
  touch(task)

  const args = [
    'wb_podcast.py',
    '--input', task.sourcePath,
    '--out', path.join(task.dir, 'podcast_master.mp3'),
    '--transcript', path.join(task.dir, 'transcript.json')
  ]
  const cfg = readConfig()
  if (cfg?.intro) args.push('--intro', String(cfg.intro))
  if (cfg?.outro) args.push('--outro', String(cfg.outro))

  runEngine(task, args, (t, r) => {
    if (r.code !== 0) {
      t.steps.master = step('failed', clipLog(r.stderr))
      t.status = 'failed'
      touch(t)
      notifyTaskFailed(t, '播客正片')
      return
    }
    t.masterPath = path.join(t.dir, 'podcast_master.mp3')
    t.steps.master = step('done')
    generateCandidates(t)
    t.status = 'ready'
    touch(t)
    notifyTaskReady(t)
  })
}

interface RawConfig {
  intro?: string | null
  outro?: string | null
  clips?: {
    count?: number | string
    min_s?: number
    max_s?: number
  }
}

function readConfig(): RawConfig | null {
  try {
    return JSON.parse(
      fs.readFileSync(path.join(WORKSPACE, 'config', 'config.json'), 'utf-8')
    ) as RawConfig
  } catch {
    return null
  }
}

export function setClips(task: WorkbenchTask, clips: WbClip[]): void {
  task.clips = clips.map((c, i) => ({ ...c, index: i + 1 }))
  touch(task)
}

export function saveCopy(task: WorkbenchTask, copy: WbCopy): void {
  task.copy = copy
  const copyDir = path.join(task.dir, 'copy')
  fs.mkdirSync(copyDir, { recursive: true })
  for (const p of PLATFORMS) {
    const doc = copy[p.key]
    const md = [
      `# ${p.label}`,
      `标题：${doc.title}`,
      '',
      doc.body,
      '',
      `话题标签：${doc.tags}`,
      `封面文字：${doc.cover}`
    ].join('\n')
    fs.writeFileSync(path.join(copyDir, `${p.file}.md`), md)
  }
  touch(task)
}

export function renderClips(task: WorkbenchTask): void {
  if (task.clips.length === 0) {
    task.steps.clips = step('failed', '没有切片，请先添加高光片段')
    task.status = 'failed'
    touch(task)
    return
  }
  task.steps.clips = step('running')
  touch(task)

  const clipsJson = path.join(task.dir, 'clips.json')
  fs.writeFileSync(clipsJson, JSON.stringify({
    clips: task.clips.map(({ index, title, start, end, reason }) => ({
      index, title, start, end, reason
    }))
  }, null, 2))

  runEngine(task, [
    'wb_slice.py',
    '--input', task.sourcePath,
    '--transcript', path.join(task.dir, 'transcript.json'),
    '--clips', clipsJson,
    '--outdir', path.join(task.dir, 'clips')
  ], (t, r) => {
    if (r.code !== 0) {
      t.steps.clips = step('failed', clipLog(r.stderr))
      t.status = 'failed'
      touch(t)
      notifyTaskFailed(t, '切片')
      return
    }
    const out = lastJsonLine(r.stdout)
    const clips = (out?.['clips'] as Array<{ file?: string }> | undefined) ?? []
    for (const clip of t.clips) {
      const hit = clips[clip.index - 1]
      if (hit?.file) clip.file = hit.file
    }
    t.steps.clips = step('done')
    t.status = 'ready'
    touch(t)
  })
}

export function genDrafts(task: WorkbenchTask): void {
  if (task.clips.length === 0) {
    task.steps.drafts = step('failed', '没有切片，请先添加高光片段')
    task.status = 'failed'
    touch(task)
    return
  }
  task.steps.drafts = step('running')
  touch(task)

  const clipsJson = path.join(task.dir, 'clips.json')
  fs.writeFileSync(clipsJson, JSON.stringify({
    clips: task.clips.map(({ index, title, start, end, reason }) => ({
      index, title, start, end, reason
    }))
  }, null, 2))

  runEngine(task, [
    'wb_draft.py',
    '--source', task.sourcePath,
    '--transcript', path.join(task.dir, 'transcript.json'),
    '--clips', clipsJson,
    '--name', task.name
  ], (t, r) => {
    if (r.code !== 0) {
      t.steps.drafts = step('failed', clipLog(r.stderr))
      t.status = 'failed'
      touch(t)
      notifyTaskFailed(t, '剪映草稿')
      return
    }
    t.steps.drafts = step('done')
    t.status = 'ready'
    touch(t)
  })
}

export function retryTask(task: WorkbenchTask): boolean {
  if (task.status !== 'failed') return false

  const order: Array<keyof WorkbenchTask['steps']> = [
    'transcribe', 'master', 'clips', 'drafts'
  ]
  const failedStep = order.find((key) => task.steps[key]?.status === 'failed')
  if (!failedStep) return false

  task.status = 'running'
  touch(task)
  if (failedStep === 'transcribe') startTranscribe(task)
  else if (failedStep === 'master') startMaster(task)
  else if (failedStep === 'clips') renderClips(task)
  else genDrafts(task)
  return true
}

export function confirmTask(task: WorkbenchTask): void {
  task.status = 'confirmed'
  const manifest = {
    taskId: task.id,
    task: task.name,
    status: 'confirmed',
    source: task.sourcePath,
    dir: task.dir,
    transcript: task.transcriptPath,
    master: task.masterPath,
    clips: task.clips,
    copy: task.copy,
    confirmedAt: new Date().toISOString()
  }
  fs.writeFileSync(
    path.join(task.dir, 'manifest.json'),
    JSON.stringify(manifest, null, 2)
  )
  tasks = tasks.filter((item) => item.id !== task.id)
  persist()
  notify()
}

export function readTranscript(task: WorkbenchTask): string {
  if (!task.transcriptPath) return ''
  const txt = task.transcriptPath.replace(/\.json$/, '.txt')
  try {
    return fs.readFileSync(txt, 'utf-8')
  } catch {
    return ''
  }
}

export function listTasks(): WorkbenchTask[] {
  return tasks.filter((task) => task.status !== 'confirmed')
}

export function getTask(id: string): WorkbenchTask | undefined {
  return tasks.find((t) => t.id === id)
}

export function listInbox(): WbMaterialFile[] {
  const inbox = path.join(WORKSPACE, 'inbox')
  fs.mkdirSync(inbox, { recursive: true })

  return fs.readdirSync(inbox, { withFileTypes: true })
    .filter((item) => item.isFile() && !item.name.startsWith('.'))
    .map((item) => {
      const filePath = path.join(inbox, item.name)
      let stat: fs.Stats
      try {
        stat = fs.statSync(filePath)
      } catch {
        return null
      }
      const extension = path.extname(item.name).toLowerCase()
      const hasVideo = VIDEO_EXTS.has(extension)
      return {
        name: item.name,
        path: filePath,
        size: stat.size,
        extension,
        recognized: hasVideo || AUDIO_EXTS.has(extension),
        hasVideo,
        updatedAt: stat.mtime.toISOString()
      }
    })
    .filter((item): item is NonNullable<typeof item> => item !== null)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

function outputKind(filePath: string): WbOutputFile['kind'] {
  const ext = path.extname(filePath).toLowerCase()
  if (VIDEO_EXTS.has(ext)) return 'video'
  if (AUDIO_EXTS.has(ext)) return 'audio'
  if (['.txt', '.md', '.srt', '.ass'].includes(ext)) return 'document'
  if (ext === '.json') return 'json'
  return 'other'
}

export function listOutputs(): WbOutputGroup[] {
  const root = path.join(WORKSPACE, 'output')
  if (!fs.existsSync(root)) return []

  return fs.readdirSync(root, { withFileTypes: true })
    .filter((item) => item.isDirectory())
    .map((item) => {
      const dirPath = path.join(root, item.name)
      const files: WbOutputFile[] = []

      function walk(current: string, depth = 0): void {
        for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
          const filePath = path.join(current, entry.name)
          if (entry.isDirectory()) {
            if (depth < 2) walk(filePath, depth + 1)
            continue
          }
          if (entry.name.startsWith('.')) continue
          const stat = fs.statSync(filePath)
          files.push({
            name: path.relative(dirPath, filePath),
            path: filePath,
            size: stat.size,
            kind: outputKind(filePath),
            updatedAt: stat.mtime.toISOString()
          })
        }
      }

      walk(dirPath)
      files.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      return {
        name: item.name,
        path: dirPath,
        updatedAt: fs.statSync(dirPath).mtime.toISOString(),
        files
      }
    })
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export function setTasksChangedHandler(handler: (() => void) | null): void {
  tasksChangedHandler = handler
}

export function getWorkspaceInfo(): WbWorkspaceInfo {
  const inbox = path.join(WORKSPACE, 'inbox')
  const output = path.join(WORKSPACE, 'output')
  return {
    workspace: WORKSPACE,
    inbox,
    output,
    tasksFile: TASKS_FILE,
    runningCount: tasks.filter((task) => task.status === 'running').length,
    readyCount: tasks.filter((task) => task.status === 'ready').length
  }
}

export function scanInbox(): WorkbenchTask[] {
  const inbox = path.join(WORKSPACE, 'inbox')
  fs.mkdirSync(inbox, { recursive: true })
  const created: WorkbenchTask[] = []
  for (const name of fs.readdirSync(inbox)) {
    const source = path.join(inbox, name)
    if (!fs.statSync(source).isFile()) continue
    const task = createTask(source)
    if (task) created.push(task)
  }
  return created
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => { setTimeout(resolve, ms) })
}

async function scanStableInbox(): Promise<void> {
  if (inboxScanning || !inboxWatchActive) return
  inboxScanning = true
  try {
    await delay(INBOX_EVENT_DELAY_MS)
    if (!inboxWatchActive) return

    const first = listInbox().filter((item) => item.recognized)
    await delay(INBOX_STABLE_DELAY_MS)
    if (!inboxWatchActive) return

    const firstSizes = new Map(first.map((item) => [item.path, item.size]))
    for (const item of listInbox()) {
      if (!item.recognized) continue
      if (firstSizes.get(item.path) !== item.size) continue
      createTask(item.path)
    }
  } finally {
    inboxScanning = false
  }
}

function scheduleInboxScan(): void {
  if (inboxScanTimer) clearTimeout(inboxScanTimer)
  inboxScanTimer = setTimeout(() => {
    inboxScanTimer = null
    void scanStableInbox()
  }, INBOX_EVENT_DELAY_MS)
}

export function startInboxWatcher(): void {
  if (inboxWatcher) return
  const inbox = path.join(WORKSPACE, 'inbox')
  fs.mkdirSync(inbox, { recursive: true })
  try {
    inboxWatcher = fs.watch(inbox, { persistent: false }, () => scheduleInboxScan())
    inboxWatchActive = true
  } catch {
    inboxWatcher = null
    inboxWatchActive = false
  }
}

export function stopInboxWatcher(): void {
  inboxWatchActive = false
  if (inboxScanTimer) {
    clearTimeout(inboxScanTimer)
    inboxScanTimer = null
  }
  inboxWatcher?.close()
  inboxWatcher = null
}

export { PLATFORMS }
