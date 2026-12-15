import type { WbCopy, WbPlatform } from './types'

export const wbPlatformLabels: Record<WbPlatform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  shipinhao: '视频号',
  fuwuhao: '服务号'
}

export function selectedPlatformCopyIssues(
  platforms: WbPlatform[],
  copy: Partial<WbCopy>
): string[] {
  return platforms.flatMap((platform) => {
    const label = wbPlatformLabels[platform]
    const issues: string[] = []
    if (!copy[platform]?.title.trim()) issues.push(`${label}标题`)
    if (!copy[platform]?.body.trim()) issues.push(`${label}正文`)
    return issues
  })
}

export function platformCopyIssues(copy: WbCopy): string[] {
  return selectedPlatformCopyIssues(Object.keys(wbPlatformLabels) as WbPlatform[], copy)
}
