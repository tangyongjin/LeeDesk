import { describe, expect, test } from 'vitest'
import { summarizeFailureLog, taskFailureReasons } from '../src/shared/failure'
import type { WorkbenchTask } from '../src/shared/types'

describe('失败原因摘要', () => {
  test('从长日志中提取关键错误行', () => {
    const log = [
      'starting',
      '[mp3 @ 0x1] Failed to find two consecutive MPEG audio frames.',
      '[in#0 @ 0x1] Error opening input: Invalid data found when processing input',
      'Traceback (most recent call last):',
      '  File "wb_transcribe.py", line 79, in <module>',
      'subprocess.CalledProcessError: returned non-zero exit status 183.'
    ].join('\n')

    expect(summarizeFailureLog(log)).toBe('Failed to find two consecutive MPEG audio frames.')
  })

  test('空日志和缺少步骤时安全返回', () => {
    expect(summarizeFailureLog('')).toBe('')
    expect(summarizeFailureLog(undefined)).toBe('')
    expect(taskFailureReasons({ id: 'task', name: 'demo' } as WorkbenchTask)).toEqual([])
  })

  test('提取任务失败步骤并补充默认提示', () => {
    const task = {
      id: 'task',
      name: 'demo',
      steps: {
        transcribe: { status: 'failed', log: 'source file not found' },
        master: { status: 'done' },
        clips: { status: 'pending' },
        drafts: { status: 'pending' }
      }
    } as unknown as WorkbenchTask

    expect(taskFailureReasons(task)).toEqual([
      { step: 'transcribe', reason: 'source file not found' }
    ])
  })
})
