import { collectEnvironmentReadiness } from '../src/main/environment/readiness.ts'

const readiness = await collectEnvironmentReadiness()

for (const check of readiness.checks) {
  console.log(`${check.status === 'ready' ? 'OK' : check.status === 'attention' ? 'WARN' : 'FAIL'}  ${check.label}  ${check.detail}`)
  if (check.remediation) console.log(`    处理：${check.remediation}`)
}

console.log(readiness.ready ? '\n真实环境就绪检查：通过' : '\n真实环境就绪检查：存在阻塞项')
process.exit(readiness.ready ? 0 : 1)
