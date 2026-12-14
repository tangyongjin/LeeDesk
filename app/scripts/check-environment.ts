import { collectEnvironmentReadiness } from '../src/main/environment/readiness.ts'

const readiness = await collectEnvironmentReadiness()

for (const check of readiness.checks) {
  console.log(`${check.status === 'ready' ? 'OK' : check.status === 'attention' ? 'WARN' : 'FAIL'}  ${check.label}  ${check.detail}`)
  if (check.remediation) console.log(`    处理：${check.remediation}`)
}

const hasBlocked = readiness.checks.some((check) => check.status === 'blocked')
console.log(readiness.ready ? '\n真实环境就绪检查：通过' : hasBlocked ? '\n真实环境就绪检查：存在阻塞项' : '\n真实环境就绪检查：存在注意项')
process.exitCode = hasBlocked ? 1 : 0
