const fs = require('fs')
const path = require('path')

const appDir = path.resolve(__dirname, '..')
const requiredVersion = fs.readFileSync(path.join(appDir, '.nvmrc'), 'utf8').trim()
const requiredMajor = Number.parseInt(requiredVersion.split('.')[0], 10)
const currentVersion = process.versions.node
const currentMajor = Number.parseInt(currentVersion.split('.')[0], 10)

if (!Number.isInteger(requiredMajor) || Number.isNaN(currentMajor) || currentMajor < requiredMajor) {
  console.error(`Node 版本过低：当前 ${currentVersion}，LeeDesk 需要 Node ${requiredVersion}。`)
  console.error('请先切换 Node 版本：source ~/.nvm/nvm.sh && nvm use，再执行 npm 命令。')
  process.exit(1)
}
