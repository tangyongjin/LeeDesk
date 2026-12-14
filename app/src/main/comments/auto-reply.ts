import type { WbPlatform } from '../../shared/types'

export interface CapturedComment {
  externalCommentId?: string
  contentId?: string
  author: string
  text: string
  canReply?: boolean
}

export type AutonomousReplyPlatform = Exclude<WbPlatform, 'fuwuhao'>

export interface AutonomousReplySelection {
  platform: AutonomousReplyPlatform
  externalCommentId: string
  contentId: string
  author: string
  text: string
  reply: string
  reason: string
}

const POSITIVE_REPLY = '谢谢支持！后续会继续分享真实的工作日常～'
const POSITIVE_TEXT = /^(?:不错不错|不错|很好|太好了|支持|感谢分享|学习了|厉害|棒|牛|喜欢)[！!~。.\s]*(?:\[[^\]]+\])*$/u
const XHS_CONCERN_TEXT = /小命要紧|注意安全|小心一点|保重身体/
const XHS_CONCERN_REPLY = '谢谢关心！后续会继续注意安全～'

export function selectAutonomousReply(
  platform: AutonomousReplyPlatform,
  comments: CapturedComment[]
): AutonomousReplySelection | null {
  const selected = comments.find((item) => {
    if (!item.canReply || !item.externalCommentId?.trim() || !item.contentId?.trim()) return false
    if (!item.author.trim() || !item.text.trim()) return false
    return POSITIVE_TEXT.test(item.text.trim())
  })

  if (!selected) return null
  return {
    platform,
    externalCommentId: selected.externalCommentId!.trim(),
    contentId: selected.contentId!.trim(),
    author: selected.author.trim(),
    text: selected.text.trim(),
    reply: POSITIVE_REPLY,
    reason: '正向反馈明确，适合保守致谢；不承诺数据、不引流、不回复敏感内容。'
  }
}

export function selectAutonomousXiaohongshuReply(
  comments: CapturedComment[]
): AutonomousReplySelection | null {
  const concern = comments.find((item) => {
    if (!item.canReply || !item.externalCommentId?.trim() || !item.contentId?.trim()) return false
    if (!item.author.trim() || !item.text.trim()) return false
    return XHS_CONCERN_TEXT.test(item.text.trim())
  })

  if (concern) {
    return {
      platform: 'xiaohongshu',
      externalCommentId: concern.externalCommentId!.trim(),
      contentId: concern.contentId!.trim(),
      author: concern.author.trim(),
      text: concern.text.trim(),
      reply: XHS_CONCERN_REPLY,
      reason: '明确表达安全关心，适合保守致谢；不讨论争议细节、不轻易承诺、不引流。'
    }
  }

  return selectAutonomousReply('xiaohongshu', comments)
}

export function selectAutonomousDouyinReply(
  comments: CapturedComment[]
): AutonomousReplySelection | null {
  return selectAutonomousReply('douyin', comments)
}
