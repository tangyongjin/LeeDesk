import { afterEach, beforeEach, expect, test } from 'vitest'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { collectEnvironmentReadiness } from '../src/main/environment/readiness'

let root = ''
let workspace = ''

beforeEach(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'leedesk-readiness-'))
  workspace = path.join(root, 'workbench')
})

afterEach(() => {
  fs.rmSync(root, { recursive: true, force: true })
})

test('本机依赖、工作区、profile 与服务号凭据齐备时判定就绪', async () => {
  for (const dir of ['config', 'inbox', 'output', 'publish', 'rpa-profiles', 'generation', 'analytics']) {
    fs.mkdirSync(path.join(workspace, dir), { recursive: true })
  }
  for (const platform of ['douyin', 'xiaohongshu', 'shipinhao']) {
    fs.mkdirSync(path.join(workspace, 'rpa-profiles', platform), { recursive: true })
  }
  const browserPath = path.join(root, 'chromium')
  fs.writeFileSync(browserPath, '')
  const configPath = path.join(workspace, 'config', 'service-account.json')
  fs.writeFileSync(configPath, JSON.stringify({
    appId: 'wx1234567890abcdef',
    appSecret: 'test-secret'
  }))
  fs.chmodSync(configPath, 0o600)

  const result = await collectEnvironmentReadiness({
    appRoot: path.join(root, 'app'),
    workspaceRoot: workspace,
    platform: 'darwin',
    nodeVersion: '22.20.0',
    chromiumExecutablePath: browserPath,
    commandStatus: () => 0
  })

  expect(result.ready).toBe(true)
  expect(result.checks.map((check) => check.status)).not.toContain('blocked')
  const service = result.checks.find((check) => check.id === 'service-account')
  expect(service?.detail).not.toContain('test-app-id')
  expect(service?.detail).not.toContain('test-secret')
})

test('AppID 格式异常时提示注意且不输出凭据', async () => {
  for (const dir of ['config', 'inbox', 'output', 'publish', 'rpa-profiles', 'generation', 'analytics']) {
    fs.mkdirSync(path.join(workspace, dir), { recursive: true })
  }
  for (const platform of ['douyin', 'xiaohongshu', 'shipinhao']) {
    fs.mkdirSync(path.join(workspace, 'rpa-profiles', platform), { recursive: true })
  }
  const browserPath = path.join(root, 'chromium')
  fs.writeFileSync(browserPath, '')
  fs.writeFileSync(path.join(workspace, 'config', 'service-account.json'), JSON.stringify({
    appId: 'wrong-app-id',
    appSecret: 'secret-value'
  }))

  const result = await collectEnvironmentReadiness({
    appRoot: path.join(root, 'app'),
    workspaceRoot: workspace,
    platform: 'darwin',
    nodeVersion: '22.20.0',
    chromiumExecutablePath: browserPath,
    commandStatus: () => 0
  })

  const service = result.checks.find((check) => check.id === 'service-account')
  expect(service?.status).toBe('attention')
  expect(service?.detail).toContain('AppID 格式不像标准服务号 AppID')
  expect(service?.detail).not.toContain('wrong-app-id')
  expect(service?.detail).not.toContain('secret-value')
  expect(result.ready).toBe(false)
  const blockedIds = result.checks.filter((check) => check.status === 'blocked').map((check) => check.id)
  expect(blockedIds).toEqual([])
})

test('服务号凭据文件权限过宽时提示注意', async () => {
  for (const dir of ['config', 'inbox', 'output', 'publish', 'rpa-profiles', 'generation', 'analytics']) {
    fs.mkdirSync(path.join(workspace, dir), { recursive: true })
  }
  for (const platform of ['douyin', 'xiaohongshu', 'shipinhao']) {
    fs.mkdirSync(path.join(workspace, 'rpa-profiles', platform), { recursive: true })
  }
  const browserPath = path.join(root, 'chromium')
  fs.writeFileSync(browserPath, '')
  const configPath = path.join(workspace, 'config', 'service-account.json')
  fs.writeFileSync(configPath, JSON.stringify({ appId: 'wx1234567890abcdef', appSecret: 'secret-value' }))
  fs.chmodSync(configPath, 0o644)

  const result = await collectEnvironmentReadiness({
    appRoot: path.join(root, 'app'),
    workspaceRoot: workspace,
    platform: 'darwin',
    nodeVersion: '22.20.0',
    chromiumExecutablePath: browserPath,
    commandStatus: () => 0
  })

  const mode = result.checks.find((check) => check.id === 'service-account-file-mode')
  expect(mode?.status).toBe('attention')
  expect(mode?.detail).toContain('0644')
  expect(mode?.remediation).toContain('chmod 600')
})

test('缺少运行件、目录、profile 或凭据时给出明确阻塞项', async () => {
  fs.mkdirSync(path.join(workspace, 'config'), { recursive: true })
  fs.writeFileSync(path.join(workspace, 'config', 'service-account.json'), JSON.stringify({
    appId: '',
    appSecret: 'secret-value'
  }))

  const result = await collectEnvironmentReadiness({
    appRoot: path.join(root, 'app'),
    workspaceRoot: workspace,
    platform: 'darwin',
    nodeVersion: '20.0.0',
    chromiumExecutablePath: path.join(root, 'missing-browser'),
    commandStatus: () => null
  })

  expect(result.ready).toBe(false)
  const ids = result.checks.filter((check) => check.status === 'blocked').map((check) => check.id)
  expect(ids).toEqual(expect.arrayContaining([
    'node',
    'workspace',
    'playwright-chromium',
    'ffmpeg',
    'rpa-profile-douyin',
    'rpa-profile-xiaohongshu',
    'rpa-profile-shipinhao',
    'service-account'
  ]))
  const service = result.checks.find((check) => check.id === 'service-account')
  expect(service?.detail).not.toContain('secret-value')
})
