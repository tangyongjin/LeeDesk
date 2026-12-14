import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'

import type { EnvironmentCheck, EnvironmentReadiness } from '../../shared/types'

export type ReadinessOptions = {
  appRoot?: string
  workspaceRoot?: string
  platform?: NodeJS.Platform
  nodeVersion?: string
  env?: NodeJS.ProcessEnv
  chromiumExecutablePath?: string
  commandStatus?: (command: string, args: string[]) => number | null
}

const REQUIRED_WORKSPACE_DIRS = [
  'config',
  'inbox',
  'output',
  'publish',
  'rpa-profiles',
  'generation',
  'analytics'
]

const RPA_PLATFORMS = ['douyin', 'xiaohongshu', 'shipinhao'] as const

function defaultCommandStatus(command: string, args: string[]): number | null {
  const result = spawnSync(command, args, { stdio: 'ignore' })
  if (result.error) return null
  return typeof result.status === 'number' ? result.status : null
}

function checkNodeVersion(version = process.versions.node): EnvironmentCheck {
  const [majorText] = version.split('.')
  const major = Number.parseInt(majorText ?? '', 10)
  if (Number.isFinite(major) && major >= 22) {
    return {
      id: 'node',
      label: 'Node 版本',
      status: 'ready',
      detail: `Node ${version}`
    }
  }

  return {
    id: 'node',
    label: 'Node 版本',
    status: 'blocked',
    detail: `当前 Node ${version || '未知'}，需要 Node v22 或以上`,
    remediation: '使用 app/.nvmrc 指定的 Node v22 再执行应用或测试。'
  }
}

function checkWorkspace(workspaceRoot: string): EnvironmentCheck {
  const missing = REQUIRED_WORKSPACE_DIRS.filter((name) => {
    try {
      return !fs.statSync(path.join(workspaceRoot, name)).isDirectory()
    } catch {
      return true
    }
  })

  if (missing.length === 0) {
    return {
      id: 'workspace',
      label: '工作区目录',
      status: 'ready',
      detail: workspaceRoot
    }
  }

  return {
    id: 'workspace',
    label: '工作区目录',
    status: 'blocked',
    detail: `${workspaceRoot} 缺少：${missing.join('、')}`,
    remediation: '启动应用生成工作区，或按目录约定补齐缺失目录。'
  }
}

function checkChromium(executablePath?: string): EnvironmentCheck {
  if (!executablePath) {
    return {
      id: 'playwright-chromium',
      label: 'Playwright Chromium',
      status: 'blocked',
      detail: '未获取浏览器路径',
      remediation: '在 app 目录执行 npx playwright install chromium。'
    }
  }

  try {
    if (fs.existsSync(executablePath)) {
      return {
        id: 'playwright-chromium',
        label: 'Playwright Chromium',
        status: 'ready',
        detail: executablePath
      }
    }
  } catch {
    // fall through to blocked
  }

  return {
    id: 'playwright-chromium',
    label: 'Playwright Chromium',
    status: 'blocked',
    detail: executablePath,
    remediation: '在 app 目录执行 npx playwright install chromium。'
  }
}

function checkFfmpeg(env: NodeJS.ProcessEnv, commandStatus: (command: string, args: string[]) => number | null): EnvironmentCheck {
  const command = env.FFMPEG_BIN || 'ffmpeg'
  const status = commandStatus(command, ['-version'])
  if (status === 0) {
    return {
      id: 'ffmpeg',
      label: 'ffmpeg',
      status: 'ready',
      detail: env.FFMPEG_BIN ? command : '系统 PATH 中可用'
    }
  }

  return {
    id: 'ffmpeg',
    label: 'ffmpeg',
    status: 'blocked',
    detail: env.FFMPEG_BIN ? `${command} 不可执行` : '系统 PATH 中未找到可用 ffmpeg',
    remediation: '安装 ffmpeg，或在 settings 中配置 FFMPEG_BIN。'
  }
}

function checkRpaProfiles(workspaceRoot: string, platform: NodeJS.Platform): EnvironmentCheck[] {
  return RPA_PLATFORMS.map((name) => {
    const profilePath = path.join(workspaceRoot, 'rpa-profiles', name)
    let exists = false
    try {
      exists = fs.statSync(profilePath).isDirectory()
    } catch {
      exists = false
    }

    if (exists) {
      return {
        id: `rpa-profile-${name}`,
        label: `${name} profile`,
        status: 'ready',
        detail: profilePath
      }
    }

    return {
      id: `rpa-profile-${name}`,
      label: `${name} profile`,
      status: 'blocked',
      detail: profilePath,
      remediation: platform === 'darwin'
        ? '通过应用内登录助手完成一次平台登录，生成本地 profile。'
        : '先在应用内完成一次平台登录，生成本地 profile。'
    }
  })
}

function checkServiceAccountFileMode(workspaceRoot: string, platform: NodeJS.Platform): EnvironmentCheck {
  if (platform === 'win32') {
    return {
      id: 'service-account-file-mode',
      label: '服务号配置权限',
      status: 'ready',
      detail: 'Windows 不按 POSIX 文件 mode 检查'
    }
  }

  const configPath = path.join(workspaceRoot, 'config', 'service-account.json')
  if (!fs.existsSync(configPath)) {
    return {
      id: 'service-account-file-mode',
      label: '服务号配置权限',
      status: 'ready',
      detail: '凭据文件未创建，暂无权限风险'
    }
  }

  try {
    const mode = fs.statSync(configPath).mode & 0o777
    if (mode === 0o600) {
      return {
        id: 'service-account-file-mode',
        label: '服务号配置权限',
        status: 'ready',
        detail: '0600（仅当前用户可读写）'
      }
    }

    return {
      id: 'service-account-file-mode',
      label: '服务号配置权限',
      status: 'attention',
      detail: `当前权限 ${mode.toString(8).padStart(4, '0')}，其他用户可能可读`,
      remediation: '执行 chmod 600 workbench/config/service-account.json'
    }
  } catch {
    return {
      id: 'service-account-file-mode',
      label: '服务号配置权限',
      status: 'attention',
      detail: '无法读取凭据文件权限'
    }
  }
}

function checkServiceAccount(workspaceRoot: string, env: NodeJS.ProcessEnv): EnvironmentCheck {
  const configPath = path.join(workspaceRoot, 'config', 'service-account.json')
  let appId = env.WECHAT_APP_ID || ''
  let appSecret = env.WECHAT_APP_SECRET || ''
  let source = '环境变量'

  if (!appId || !appSecret) {
    try {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as Record<string, unknown>
      appId = String(config.appId ?? '').trim()
      appSecret = String(config.appSecret ?? '').trim()
      source = configPath
    } catch {
      appId = ''
      appSecret = ''
    }
  }

  if (appId && appSecret) {
    const looksLikeAppId = /^wx[0-9a-zA-Z]{16}$/.test(appId)
    if (looksLikeAppId) {
      return {
        id: 'service-account',
        label: '服务号凭据',
        status: 'ready',
        detail: `${source} 已配置`
      }
    }

    return {
      id: 'service-account',
      label: '服务号凭据',
      status: 'attention',
      detail: `${source} 已填写，但 AppID 格式不像标准服务号 AppID`,
      remediation: '确认使用「wx」开头的 18 位 AppID；不要填写 AppSecret 或普通账号名。'
    }
  }

  return {
    id: 'service-account',
    label: '服务号凭据',
    status: 'blocked',
    detail: 'appId 或 appSecret 未填写',
    remediation: '本地填写 workbench/config/service-account.json，不要把凭据提交或粘贴到聊天。'
  }
}

export async function collectEnvironmentReadiness(options: ReadinessOptions = {}): Promise<EnvironmentReadiness> {
  const env = options.env ?? process.env
  const appRoot = options.appRoot ?? process.cwd()
  const workspaceRoot = options.workspaceRoot
    ?? env.WB_ROOT
    ?? path.join(path.resolve(appRoot, '..'), 'workbench')
  const platform = options.platform ?? process.platform
  const commandStatus = options.commandStatus ?? defaultCommandStatus

  let chromiumPath = options.chromiumExecutablePath
  if (!chromiumPath) {
    try {
      const { chromium } = await import('playwright')
      chromiumPath = chromium.executablePath()
    } catch {
      chromiumPath = undefined
    }
  }

  const checks: EnvironmentCheck[] = [
    checkNodeVersion(options.nodeVersion),
    checkWorkspace(workspaceRoot),
    checkChromium(chromiumPath),
    checkFfmpeg(env, commandStatus),
    ...checkRpaProfiles(workspaceRoot, platform),
    checkServiceAccount(workspaceRoot, env),
    checkServiceAccountFileMode(workspaceRoot, platform)
  ]

  return {
    ready: checks.every((check) => check.status === 'ready'),
    checks
  }
}
