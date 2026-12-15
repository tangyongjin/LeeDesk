import type { WbCopy, WbPlatform } from './types'

export const wbPlatformLabels: Record<WbPlatform, string> = {
  douyin: '抖音',
  xiaohongshu: '小红书',
  shipinhao: '视频号',
  fuwuhao: '服务号'
}

export function platformCopyIssues(copy: WbCopy): string[] {
  return (Object.keys(wbPlatformLabels) as WbPlatform[]).flatMap((platform) => {
    const label = wbPlatformLabels[platform]
    const issues: string[] = []
    if (!copy[platform].title.trim()) issues.push(`${label}标题`)
    if (!copy[platform].body.trim()) issues.push(`${label}正文`)
    return issues
  })
}
