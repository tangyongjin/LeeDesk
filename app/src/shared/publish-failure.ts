import type { PublishPackage, WbPlatform } from './types'

const PLATFORMS: WbPlatform[] = ['douyin', 'xiaohongshu', 'shipinhao', 'fuwuhao']

const PLATFORM_LABELS: Record<WbPlatform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  shipinhao: '视频号',
  fuwuhao: '服务号'
}

export interface PublishFailureSummary {
  platform: WbPlatform
  label: string
  reason: string
}

function cleanReason(value: string | undefined, limit = 140): string {
  const clean = value?.replace(/\s+/g, ' ').trim() ?? ''
  if (!clean) return '原因未返回'
  return clean.length > limit ? `${clean.slice(0, limit)}…` : clean
}

export function publishFailureReasons(
  package_: PublishPackage
): Array<PublishFailureSummary> {
  return PLATFORMS
    .filter((platform) => package_.platforms[platform]?.status === 'failed')
    .map((platform) => ({
      platform,
      label: PLATFORM_LABELS[platform],
      reason: cleanReason(package_.platforms[platform]?.message)
    }))
}
