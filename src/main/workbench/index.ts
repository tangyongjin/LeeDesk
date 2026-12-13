import { BrowserWindow, app } from 'electron'
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { randomUUID } from 'node:crypto'
import type {
  WbClip,
  WbCopy,
  WbStep,
  WorkbenchTask
} from '../../shared/types'
import { emptyWbCopy } from '../../shared/types'

const WORKSPACE = process.env['WB_ROOT'] ?? path.join(app.getAppPath(), 'workbench')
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

// ---------- 持久化 ----------

export function loadTasks(): void {
  try {
    tasks = JSON.parse(fs.readFileSync(TASKS_FILE, 'utf-8')) as WorkbenchTask[]
  } catch {
    tasks = []
  }
}

function persist(): void {
  fs.mkdirSync(WORKSPACE, { recursive: true })
  fs.writeFileSync(TASKS_FILE, JSON.stringify(tasks, null, 2))
}

function notify(): void {
  persist()
  for (const win of BrowserWindow.getAllWindows()) {
    win.webContents.send('wb:tasks-updated')
  }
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
      return
    }
    const out = lastJsonLine(r.stdout)
    t.transcriptPath = path.join(t.dir, 'transcript.json')
    t.steps.transcribe = step('done')

    if (t.hasVideo) {
      t.steps.master = step('skipped', '视频素材不处理播客正片')
      t.status = 'ready'
    } else {
      startMaster(t)
    }
    touch(t)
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
      return
    }
    t.masterPath = path.join(t.dir, 'podcast_master.mp3')
    t.steps.master = step('done')
    t.status = 'ready'
    touch(t)
  })
}

interface RawConfig {
  intro?: string | null
  outro?: string | null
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
      touch(t)
      return
    }
    const out = lastJsonLine(r.stdout)
    const clips = (out?.['clips'] as Array<{ file?: string }> | undefined) ?? []
    for (const clip of t.clips) {
      const hit = clips[clip.index - 1]
      if (hit?.file) clip.file = hit.file
    }
    t.steps.clips = step('done')
    touch(t)
  })
}

export function genDrafts(task: WorkbenchTask): void {
  if (task.clips.length === 0) {
    task.steps.drafts = step('failed', '没有切片，请先添加高光片段')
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
      touch(t)
      return
    }
    t.steps.drafts = step('done')
    touch(t)
  })
}

export function confirmTask(task: WorkbenchTask): void {
  task.status = 'confirmed'
  const manifest = {
    task: task.name,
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
  touch(task)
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
  return tasks
}

export function getTask(id: string): WorkbenchTask | undefined {
  return tasks.find((t) => t.id === id)
}

export { PLATFORMS }
