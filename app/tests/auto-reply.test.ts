import { expect, test } from 'vitest'
import {
  selectAutonomousDouyinReply,
  selectAutonomousReply,
  selectAutonomousXiaohongshuReply
} from '../src/main/comments/auto-reply'

const comments = [
  { author: 'A', text: '这个说法有问题', canReply: true, externalCommentId: 'c1', contentId: 'p1' },
  { author: '@凯哥', text: '不错不错', canReply: true, externalCommentId: 'c2', contentId: 'p1' },
  { author: 'C', text: '[赞][赞][赞]', canReply: true, externalCommentId: 'c3', contentId: 'p1' },
  { author: 'D', text: '很好', canReply: false, externalCommentId: 'c4', contentId: 'p1' }
]

test('自主回复只选择可回复的正向评论', () => {
  const selected = selectAutonomousDouyinReply(comments)
  expect(selected).toMatchObject({
    platform: 'douyin',
    externalCommentId: 'c2',
    contentId: 'p1',
    author: '@凯哥',
    text: '不错不错',
    reply: '谢谢支持！后续会继续分享真实的工作日常～'
  })
  expect(selected?.reason).toContain('保守致谢')
})

test('同一规则可用于小红书和视频号', () => {
  for (const platform of ['xiaohongshu', 'shipinhao'] as const) {
    expect(selectAutonomousReply(platform, comments)).toMatchObject({
      platform,
      externalCommentId: 'c2',
      contentId: 'p1'
    })
  }
})

test('没有安全候选时不返回回复', () => {
  expect(selectAutonomousDouyinReply([comments[0]])).toBeNull()
  expect(selectAutonomousReply('xiaohongshu', [comments[0]])).toBeNull()
})

test('小红书安全关心评论使用保守致谢', () => {
  const selected = selectAutonomousXiaohongshuReply([
    { author: 'A', text: '这种说法有问题', canReply: true, externalCommentId: 'c1', contentId: 'p1' },
    { author: 'B', text: '姐妹，还是小命要紧', canReply: true, externalCommentId: 'c2', contentId: 'p1' },
    { author: 'C', text: '小命不保了，里面太危险', canReply: true, externalCommentId: 'c3', contentId: 'p1' }
  ])
  expect(selected).toMatchObject({
    platform: 'xiaohongshu',
    externalCommentId: 'c2',
    contentId: 'p1',
    reply: '谢谢关心！后续会继续注意安全～'
  })
  expect(selected?.reason).toContain('安全关心')
})

test('小红书没有安全候选时不返回回复', () => {
  expect(selectAutonomousXiaohongshuReply([])).toBeNull()
})
