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
