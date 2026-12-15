import { describe, expect, test } from 'vitest'
import { platformCopyIssues } from '../src/shared/workbench-copy'
import type { WbCopy } from '../src/shared/types'

const completeCopy: WbCopy = {
  douyin: { title: '抖音标题', body: '抖音正文', tags: '', cover: '' },
  xiaohongshu: { title: '小红书标题', body: '小红书正文', tags: '', cover: '' },
  shipinhao: { title: '视频号标题', body: '视频号正文', tags: '', cover: '' },
  fuwuhao: { title: '服务号标题', body: '服务号正文', tags: '', cover: '' }
}

describe('任务确认前文案校验', () => {
  test('四平台标题和正文完整时允许确认', () => {
    expect(platformCopyIssues(completeCopy)).toEqual([])
  })

  test('逐项提示缺失标题和正文并保持平台顺序', () => {
    const copy: WbCopy = {
      ...completeCopy,
      douyin: { ...completeCopy.douyin, title: '   ' },
      shipinhao: { ...completeCopy.shipinhao, body: '' }
    }

    expect(platformCopyIssues(copy)).toEqual(['抖音标题', '视频号正文'])
  })

  test('多平台多项缺失按平台和字段顺序返回', () => {
    const copy: WbCopy = {
      douyin: { ...completeCopy.douyin, body: '' },
      xiaohongshu: { ...completeCopy.xiaohongshu, title: '', body: ' ' },
      shipinhao: { ...completeCopy.shipinhao, title: '视频号标题', body: '视频号正文' },
      fuwuhao: { ...completeCopy.fuwuhao, title: '服务号标题', body: '' }
    }

    expect(platformCopyIssues(copy)).toEqual([
      '抖音正文',
      '小红书标题',
      '小红书正文',
      '服务号正文'
    ])
  })
})
