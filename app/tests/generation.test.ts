import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type { GenerationAsset, GenerationAssetKind } from '../src/shared/types'

const spawnMock = vi.fn()
vi.mock('node:child_process', () => ({
  spawn: (...args: Parameters<typeof spawnMock>) => spawnMock(...args)
}))

let root = ''
let workspace = ''

function mediaFile(name: string, body = 'media'): string {
  const file = path.join(root, name)
  fs.writeFileSync(file, body)
  return file
}

function fakeChild(code = 0) {
  return {
    stdout: { on: vi.fn() },
    stderr: { on: vi.fn() },
    on: vi.fn((event: string, callback: (...args: any[]) => void) => {
      if (event === 'close') setTimeout(() => callback(code), 0)
      return undefined
    })
  }
}

async function importAsset(kind: GenerationAssetKind, options: Partial<{ authorized: boolean }> = {}): Promise<GenerationAsset> {
  const { importGenerationAsset } = await import('../src/main/generation')
  return importGenerationAsset({
    sourcePath: mediaFile(`${kind}.png`, kind),
    kind,
    name: `${kind} material`,
    source: '自有素材库',
    license: '自有授权，可用',
    tags: ['城市', '产品'],
    authorized: options.authorized ?? true
  })
}

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-generation-'))
  workspace = path.join(root, 'workbench')
  process.env.WB_ROOT = workspace
  spawnMock.mockReset()
})

afterEach(() => {
  vi.resetModules()
  vi.unstubAllGlobals()
  delete process.env.D_ID_API_KEY
  delete process.env.AI_PERSONA_IMAGE_BASE
  delete process.env.WB_ROOT
  delete process.env.FFMPEG_BIN
  fs.rmSync(root, { recursive: true, force: true })
})

test('登记素材时复制文件并保留来源与授权记录', async () => {
  const digital = await importAsset('digital_human')
  const broll = await importAsset('broll')
  const { listGenerationAssets, getGenerationWorkspaceInfo } = await import('../src/main/generation')

  const assets = listGenerationAssets()
  expect(assets).toHaveLength(2)
  expect(assets.map((asset) => asset.kind)).toEqual(['broll', 'digital_human'])
  expect(fs.existsSync(digital.path)).toBe(true)
  expect(fs.existsSync(broll.path)).toBe(true)
  expect(fs.readFileSync(digital.path, 'utf-8')).toBe('digital_human')
  expect(assets[0].originalSource).toBe('自有素材库')
  expect(assets[0].license).toContain('自有授权')
  expect(getGenerationWorkspaceInfo().assets).toBe(2)
})

test('真人素材未确认肖像授权时拒绝登记', async () => {
  const { importGenerationAsset } = await import('../src/main/generation')
  await expect(importGenerationAsset({
    sourcePath: mediaFile('person.mp4'),
    kind: 'presenter',
    name: '真人素材',
    source: '自拍',
    license: '肖像授权书 A-001',
    authorized: false
  })).rejects.toThrow(/肖像授权/)
  expect(fs.existsSync(path.join(workspace, 'generation', 'registry.json'))).toBe(false)
})

test('数字人合成调用 ffmpeg 并强制 AI 标识', async () => {
  const asset = await importAsset('digital_human')
  const source = mediaFile('voice.wav')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  spawnMock.mockImplementation(() => fakeChild(0))
  const { createGenerationRun, listGenerationRuns } = await import('../src/main/generation')

  const run = await createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'digital_human',
    assetIds: [asset.id],
    textPrompt: '开场播报'
  })

  expect(spawnMock).toHaveBeenCalled()
  const [binary, args] = spawnMock.mock.calls[0]
  expect(binary).toBe('ffmpeg')
  const argv = args as string[]
  expect(argv).toContain('-loop')
  expect(argv).toContain(asset.path)
  expect(argv).toContain(source)
  const filter = argv[argv.indexOf('-filter_complex') + 1]
  expect(filter).toContain('AI 生成')
  expect(argv[argv.length - 1]).toBe(run.outputPath)
  expect(listGenerationRuns()[0].status).toBe('succeeded')
  expect(listGenerationRuns()[0].message).toContain('自有素材库')
})

test('外部数字人模型通过 command 模板生成并强制 AI 标识', async () => {
  const asset = await importAsset('digital_human')
  const source = mediaFile('voice.wav')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  const command = path.join(root, 'model-runner')
  fs.writeFileSync(command, 'model runner')
  const rawOutputPath = path.join(taskDir, 'generation', 'will-be-replaced.mp4')
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    name: 'Test Human Model',
    command,
    args: [
      '--image', '{assetPath}',
      '--audio', '{audioPath}',
      '--prompt', '{prompt}',
      '--output', '{rawOutputPath}'
    ],
    timeoutMs: 900000
  }))
  spawnMock.mockImplementation((binary: string, args: string[]) => {
    if (binary === command) {
      const output = args[args.length - 1]
      fs.writeFileSync(output, 'raw digital human video')
    }
    return fakeChild(0)
  })
  const { createGenerationRun, listGenerationRuns, getGenerationWorkspaceInfo } = await import('../src/main/generation')
  expect(getGenerationWorkspaceInfo().digitalHuman.status).toBe('ready')

  const run = await createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'digital_human',
    assetIds: [asset.id],
    textPrompt: '开场播报'
  })

  expect(spawnMock).toHaveBeenCalledTimes(2)
  const [modelBinary, modelArgs] = spawnMock.mock.calls[0]
  const argv = modelArgs as string[]
  expect(modelBinary).toBe(command)
  expect(argv).toContain(asset.path)
  expect(argv).toContain(source)
  expect(argv).toContain('开场播报')
  expect(argv.some((arg) => arg.startsWith(path.join(taskDir, 'generation', 'digital_human-external-')))).toBe(true)
  expect(fs.existsSync(rawOutputPath)).toBe(false)

  const [postBinary, postArgs] = spawnMock.mock.calls[1]
  const postArgv = postArgs as string[]
  expect(postBinary).toBe('ffmpeg')
  expect(postArgv[postArgv.indexOf('-filter_complex') + 1]).toContain('AI 生成')
  expect(postArgv[postArgv.length - 1]).toBe(run.outputPath)
  expect(run.message).toContain('Test Human Model')
  expect(listGenerationRuns()[0].status).toBe('succeeded')
})

test('外部数字人模型配置无效时直接失败且显示状态', async () => {
  const asset = await importAsset('digital_human')
  const source = mediaFile('voice.wav')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    name: 'Broken Model',
    command: path.join(root, 'model-runner'),
    args: ['--image', '{assetPath}']
  }))
  const { createGenerationRun, listGenerationRuns, getGenerationWorkspaceInfo } = await import('../src/main/generation')
  const provider = getGenerationWorkspaceInfo().digitalHuman
  expect(provider.status).toBe('invalid')
  expect(provider.message).toContain('{rawOutputPath}')

  await expect(createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'digital_human',
    assetIds: [asset.id]
  })).rejects.toThrow('外部数字人模型配置无效')
  expect(listGenerationRuns()[0].status).toBe('failed')
})

test('D-ID 云端数字人通过上传 / 创建 / 轮询 / 下载生成', async () => {
  const asset = await importAsset('digital_human')
  const audio = mediaFile('voice.wav')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    provider: 'd_id',
    name: 'D-ID Human',
    apiKey: 'test-user:test-password',
    voiceId: 'zh-CN-XiaoxiaoNeural',
    pollIntervalMs: 0,
    timeoutMs: 1000
  }))
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof URL ? input.toString() : String(input)
    const method = init?.method ?? 'GET'
    if (url === 'https://api.d-id.com/images' && method === 'POST') {
      return new Response(JSON.stringify({ url: 'https://did.example/image.png' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/audios' && method === 'POST') {
      return new Response(JSON.stringify({ url: 'https://did.example/audio.wav' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/talks' && method === 'POST') {
      return new Response(JSON.stringify({ id: 'talk-1', status: 'created' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/talks/talk-1') {
      return new Response(JSON.stringify({ status: 'done', result_url: 'https://did.example/result.mp4' }))
    }
    if (url === 'https://did.example/result.mp4') {
      return new Response('d-id video')
    }
    throw new Error(`unexpected fetch: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  spawnMock.mockImplementation(() => fakeChild(0))
  const { createGenerationRun, getGenerationWorkspaceInfo, listGenerationRuns } = await import('../src/main/generation')
  expect(getGenerationWorkspaceInfo().digitalHuman.provider).toBe('d_id')
  expect(getGenerationWorkspaceInfo().digitalHuman.status).toBe('ready')

  const run = await createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: audio,
    audioPath: audio,
    mode: 'digital_human',
    assetIds: [asset.id]
  })

  expect(fetchMock).toHaveBeenCalledTimes(5)
  expect(run.outputPath).toContain('digital_human-')
  expect(run.message).toContain('D-ID Human')
  const auth = (fetchMock.mock.calls[2][1] as RequestInit).headers as Record<string, string>
  expect(auth.Authorization).toBe('Basic dGVzdC11c2VyOnRlc3QtcGFzc3dvcmQ=')
  expect(listGenerationRuns()[0].status).toBe('succeeded')
})

test('自动形象联网登记后交给 D-ID 并用原音频驱动', async () => {
  process.env.AI_PERSONA_IMAGE_BASE = 'https://persona.example'
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    provider: 'd_id',
    name: 'D-ID Human',
    apiKey: 'test-user:test-password',
    pollIntervalMs: 0,
    timeoutMs: 1000
  }))
  const audio = mediaFile('voice.wav')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof URL ? input.toString() : String(input)
    const method = init?.method ?? 'GET'
    if (url.startsWith('https://persona.example/prompt/') && method === 'GET') {
      return new Response(new Uint8Array(2048).fill(7), { headers: { 'content-type': 'image/jpeg' } })
    }
    if (url === 'https://api.d-id.com/images' && method === 'POST') {
      return new Response(JSON.stringify({ url: 'https://did.example/image.png' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/audios' && method === 'POST') {
      return new Response(JSON.stringify({ url: 'https://did.example/audio.wav' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/talks' && method === 'POST') {
      return new Response(JSON.stringify({ id: 'talk-auto', status: 'created' }), { status: 201 })
    }
    if (url === 'https://api.d-id.com/talks/talk-auto') {
      return new Response(JSON.stringify({ status: 'done', result_url: 'https://did.example/result.mp4' }))
    }
    if (url === 'https://did.example/result.mp4') return new Response('d-id video')
    throw new Error(`unexpected fetch: ${method} ${url}`)
  })
  vi.stubGlobal('fetch', fetchMock)
  spawnMock.mockImplementation(() => fakeChild(0))
  const { createGenerationRun, listGenerationAssets, listGenerationRuns } = await import('../src/main/generation')

  const run = await createGenerationRun({
    taskId: 'task-1',
    taskName: '鬼话闲谈',
    taskDir,
    sourcePath: audio,
    mode: 'digital_human',
    assetIds: [],
    autoPersona: true,
    personaQuery: '法师讲述民间故事'
  })

  expect(fetchMock).toHaveBeenCalledTimes(6)
  expect(fetchMock.mock.calls[0][0]).toContain('https://persona.example/prompt/')
  const assets = listGenerationAssets()
  expect(assets[0].kind).toBe('digital_human')
  expect(assets[0].tags).toContain('自动形象')
  expect(assets[0].tags).toContain('AI 合成')
  expect(assets[0].license).toContain('未使用真人肖像')
  const talkInit = fetchMock.mock.calls[3][1] as RequestInit
  const body = JSON.parse(String(talkInit.body)) as { script: { type: string; audio_url: string } }
  expect(body.script.type).toBe('audio')
  expect(body.script.audio_url).toBe('https://did.example/audio.wav')
  expect(run.message).toContain('原音频口型')
  expect(listGenerationRuns()[0].status).toBe('succeeded')
})

test('外部模型处理视频切片时先提取原音频', async () => {
  const asset = await importAsset('digital_human')
  const source = mediaFile('clip.mp4')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  const command = path.join(root, 'model-runner')
  fs.writeFileSync(command, 'model runner')
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    name: 'Test Human Model',
    command,
    args: ['--image', '{assetPath}', '--audio', '{audioPath}', '--output', '{rawOutputPath}'],
    timeoutMs: 900000
  }))
  spawnMock.mockImplementation((binary: string, args: string[]) => {
    const argv = args as string[]
    if (binary === 'ffmpeg' && argv.includes('-vn')) {
      fs.writeFileSync(argv[argv.length - 1], 'extracted original audio')
    }
    if (binary === command) {
      fs.writeFileSync(argv[argv.length - 1], 'raw digital human video')
    }
    return fakeChild(0)
  })
  const { createGenerationRun, listGenerationRuns } = await import('../src/main/generation')

  const run = await createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'digital_human',
    assetIds: [asset.id]
  })

  expect(spawnMock).toHaveBeenCalledTimes(3)
  const extractionArgv = spawnMock.mock.calls[0][1] as string[]
  expect(extractionArgv).toContain('-vn')
  expect(extractionArgv).toContain('pcm_s16le')
  const modelArgv = spawnMock.mock.calls[1][1] as string[]
  expect(modelArgv).toContain(asset.path)
  expect(modelArgv.some((arg) => arg.endsWith('.wav'))).toBe(true)
  expect(run.message).toContain('原音频口型')
  expect(listGenerationRuns()[0].status).toBe('succeeded')
})

test('D-ID 缺少凭据时不触发云端请求并显示配置错误', async () => {
  delete process.env.D_ID_API_KEY
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'digital-human.json'), JSON.stringify({
    enabled: true,
    provider: 'd_id',
    name: 'D-ID Human'
  }))
  const fetchMock = vi.fn()
  vi.stubGlobal('fetch', fetchMock)
  const { getGenerationWorkspaceInfo } = await import('../src/main/generation')
  const provider = getGenerationWorkspaceInfo().digitalHuman
  expect(provider.status).toBe('invalid')
  expect(provider.message).toContain('缺少 D-ID API key')
  expect(fetchMock).not.toHaveBeenCalled()
})

test('B-roll 匹配与合成保留源音频并带标识', async () => {
  const broll = await importAsset('broll')
  const presenter = await importAsset('presenter')
  const { matchBrollAssets, createGenerationRun } = await import('../src/main/generation')
  const matched = matchBrollAssets('这里是城市产品介绍')
  expect(matched.map((asset) => asset.id)).toContain(broll.id)

  const source = mediaFile('clip.mp4')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  spawnMock.mockImplementation(() => fakeChild(0))
  await createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'broll',
    assetIds: [broll.id]
  })
  const argv = spawnMock.mock.calls[0][1] as string[]
  const filter = argv[argv.indexOf('-filter_complex') + 1]
  expect(filter).toContain('[broll]')
  expect(filter).toContain('overlay=36:36')
  expect(filter).toContain('AI 生成')
  expect(argv).toContain(presenter.path ? broll.path : '')
})

test('ffmpeg 失败时记录失败、抛出摘要且不误报成功', async () => {
  const asset = await importAsset('presenter', { authorized: true })
  const { createGenerationRun, listGenerationRuns } = await import('../src/main/generation')
  const source = mediaFile('clip.mp4')
  const taskDir = path.join(root, 'task')
  fs.mkdirSync(taskDir)
  const child = fakeChild(1)
  child.stderr.on.mockImplementation((event: string, callback: (data: Buffer) => void) => {
    if (event === 'data') callback(Buffer.from('overlay filter failed'))
    return undefined
  })
  spawnMock.mockImplementation(() => child)

  await expect(createGenerationRun({
    taskId: 'task-1',
    taskName: 'demo',
    taskDir,
    sourcePath: source,
    mode: 'presenter',
    assetIds: [asset.id]
  })).rejects.toThrow('overlay filter failed')
  const failed = listGenerationRuns()[0]
  expect(failed.status).toBe('failed')
  expect(failed.message).toContain('overlay filter failed')
})

test('缺少素材或来源时不能登记', async () => {
  const { importGenerationAsset } = await import('../src/main/generation')
  await expect(importGenerationAsset({
    sourcePath: path.join(root, 'missing.png'),
    kind: 'broll',
    name: '缺失',
    source: '来源',
    license: '授权'
  })).rejects.toThrow(/素材文件不存在/)
})
