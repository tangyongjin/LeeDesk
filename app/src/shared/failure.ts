import type { WorkbenchTask } from './types'

const NOISE_PATTERN = /^(traceback \(most recent call last\):|file "|subprocess\.calledprocesserror:)/i
const ERROR_PATTERN = /(error|failed|失败|invalid|无效|不存在|not found|no such|denied|timed out|超时|exception)/i

export function summarizeFailureLog(log: string | undefined, limit = 180): string {
  if (!log) return ''
  const lines = log.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  const meaningful = lines
    .filter((line) => !NOISE_PATTERN.test(line))
    .map((line) => line.replace(/^\[[^\]]+\]\s*/, ''))
  const reason = meaningful.find((line) => ERROR_PATTERN.test(line)) ?? meaningful[0] ?? ''
  return reason.length > limit ? `${reason.slice(0, limit)}…` : reason
}

export function taskFailureReasons(
  task: WorkbenchTask
): Array<{ step: keyof WorkbenchTask['steps']; reason: string }> {
  if (!task.steps) return []
  return Object.entries(task.steps)
    .filter(([, step]) => step.status === 'failed')
    .map(([key, step]) => ({
      step: key as keyof WorkbenchTask['steps'],
      reason: summarizeFailureLog(step.log) || '请查看任务详情'
    }))
}
